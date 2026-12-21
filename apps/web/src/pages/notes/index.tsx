import { useCallback, useEffect, useMemo, useRef, useState, type FormEvent } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';
import { AlertTriangle, ArrowLeft, Eye, EyeOff, KeyRound, Lock, LockKeyhole, Plus, Save, Search, ShieldCheck, ShieldAlert, Trash2 } from 'lucide-react';
import { formatDateTime } from '@atlas/shared';
import { ApiError, del, get, post, put } from '@/lib/api';
import { newVault, openNote, sealNote, unlockVault, type NoteContent } from '@/lib/note-crypto';
import { PageHeader } from '@/components/layout/page-header';
import { EmptyState } from '@/components/data/empty-state';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { Input, Textarea } from '@/components/ui/input';
import { Field } from '@/components/form/field';
import { Checkbox, Label } from '@/components/ui/misc';
import { Dialog, DialogContent } from '@/components/ui/dialog';
import { useConfirm } from '@/components/ui/confirm';
import { cn } from '@/lib/utils';

/** Bloqueia sozinho depois deste tempo sem interação. */
const AUTO_LOCK_MS = 10 * 60 * 1000;
const MIN_PASSWORD = 8;

type VaultInfo = { exists: false } | { exists: true; salt: string; iterations: number; verifier: string };
interface EncNote {
  id: string;
  ciphertext: string;
  createdAt: string;
  updatedAt: string;
}
interface Note extends NoteContent {
  id: string;
  updatedAt: string;
}

const errMsg = (e: unknown) => (e instanceof ApiError || e instanceof Error ? e.message : 'Não foi possível concluir.');

export default function PrivateNotesPage() {
  const vault = useQuery({ queryKey: ['private-notes', 'vault'], queryFn: () => get<VaultInfo>('/private-notes/vault'), staleTime: 0 });
  const [key, setKey] = useState<CryptoKey | null>(null);
  const lock = useCallback(() => setKey(null), []);

  const header = (
    <PageHeader
      title="Bloco de notas privado"
      description="Anotações confidenciais, protegidas por uma senha só sua. Cada administrador tem o próprio bloco; nada é compartilhado."
      actions={
        key ? (
          <Button variant="outline" onClick={lock}>
            <Lock /> Bloquear
          </Button>
        ) : undefined
      }
    />
  );

  if (vault.isLoading) return header;
  if (vault.error) {
    const blocked = vault.error instanceof ApiError && vault.error.status === 403;
    return (
      <>
        {header}
        <EmptyState
          icon={ShieldAlert}
          title={blocked ? 'Acesso exclusivo do administrador' : 'Não foi possível abrir o bloco de notas'}
          description={blocked ? 'O bloco de notas privado é exclusivo do administrador da empresa.' : errMsg(vault.error)}
        />
      </>
    );
  }
  const v = vault.data!;
  return (
    <>
      {header}
      {!v.exists ? (
        <CreateVault onCreated={setKey} />
      ) : !key ? (
        <Unlock vault={v} onUnlocked={setKey} />
      ) : (
        <Notebook cryptoKey={key} vault={v} onLock={lock} onRekeyed={setKey} />
      )}
    </>
  );
}

function PasswordInput({ value, onChange, autoFocus, autoComplete, placeholder }: { value: string; onChange: (v: string) => void; autoFocus?: boolean; autoComplete: string; placeholder?: string }) {
  const [show, setShow] = useState(false);
  return (
    <div className="relative">
      <Input
        type={show ? 'text' : 'password'}
        value={value}
        onChange={(e) => onChange(e.target.value)}
        autoFocus={autoFocus}
        autoComplete={autoComplete}
        placeholder={placeholder}
        className="h-11 rounded-xl pr-11"
      />
      <button
        type="button"
        onClick={() => setShow((s) => !s)}
        className="absolute right-1.5 top-1/2 -translate-y-1/2 rounded-md p-2 text-muted-foreground hover:text-foreground focus-ring"
        aria-label={show ? 'Ocultar senha' : 'Mostrar senha'}
      >
        {show ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
      </button>
    </div>
  );
}

function VaultCard({ icon: Icon, title, children }: { icon: typeof Lock; title: string; children: React.ReactNode }) {
  return (
    <Card className="mx-auto max-w-md p-6 sm:p-8">
      <div className="mb-5 flex flex-col items-center text-center">
        <div className="mb-3 flex h-14 w-14 items-center justify-center rounded-2xl bg-gradient-to-br from-primary to-brand-700 text-primary-foreground shadow-md shadow-primary/25">
          <Icon className="h-6 w-6" />
        </div>
        <h2 className="font-display text-xl font-extrabold tracking-tight">{title}</h2>
      </div>
      {children}
    </Card>
  );
}

function Warning({ children }: { children: React.ReactNode }) {
  return (
    <div className="flex gap-2.5 rounded-xl border border-warning/40 bg-warning/10 p-3 text-xs leading-relaxed text-foreground">
      <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-warning" />
      <div>{children}</div>
    </div>
  );
}

function CreateVault({ onCreated }: { onCreated: (k: CryptoKey) => void }) {
  const qc = useQueryClient();
  const [pw, setPw] = useState('');
  const [pw2, setPw2] = useState('');
  const [ack, setAck] = useState(false);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  async function submit(e: FormEvent) {
    e.preventDefault();
    if (pw.length < MIN_PASSWORD) return setError(`A senha precisa ter pelo menos ${MIN_PASSWORD} caracteres.`);
    if (pw !== pw2) return setError('As senhas não conferem.');
    if (!ack) return setError('Confirme que entendeu que a senha não pode ser recuperada.');
    setBusy(true);
    setError('');
    try {
      const { key, vault } = await newVault(pw);
      await post('/private-notes/vault', vault);
      await qc.invalidateQueries({ queryKey: ['private-notes', 'vault'] });
      onCreated(key);
      toast.success('Bloco de notas criado e protegido.');
    } catch (err) {
      setError(errMsg(err));
    } finally {
      setBusy(false);
    }
  }

  return (
    <VaultCard icon={ShieldCheck} title="Crie a senha do seu bloco de notas">
      <p className="mb-5 text-center text-sm text-muted-foreground">
        Use uma senha diferente da senha de acesso ao sistema. Suas notas são criptografadas no seu navegador com ela, antes de serem salvas.
      </p>
      <form className="space-y-4" onSubmit={submit}>
        <Field label="Senha do bloco de notas" hint={`Mínimo de ${MIN_PASSWORD} caracteres`}>
          <PasswordInput value={pw} onChange={setPw} autoFocus autoComplete="new-password" />
        </Field>
        <Field label="Repita a senha">
          <PasswordInput value={pw2} onChange={setPw2} autoComplete="new-password" />
        </Field>
        <Warning>
          <strong>Guarde bem esta senha.</strong> Ninguém consegue recuperá-la, nem o suporte nem o administrador. Se você esquecer, só será possível apagar o bloco e começar de novo, e as notas serão perdidas.
        </Warning>
        <div className="flex items-start gap-2.5">
          <Checkbox id="ack" checked={ack} onCheckedChange={(c) => setAck(c === true)} className="mt-0.5" />
          <Label htmlFor="ack" className="text-sm font-normal leading-snug">Entendi que, se eu esquecer a senha, perco as notas.</Label>
        </div>
        {error && <p className="text-sm font-medium text-destructive" role="alert">{error}</p>}
        <Button type="submit" className="h-11 w-full rounded-xl" loading={busy}>
          <LockKeyhole /> Criar bloco de notas
        </Button>
      </form>
    </VaultCard>
  );
}

function Unlock({ vault, onUnlocked }: { vault: Extract<VaultInfo, { exists: true }>; onUnlocked: (k: CryptoKey) => void }) {
  const [pw, setPw] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [resetOpen, setResetOpen] = useState(false);

  async function submit(e: FormEvent) {
    e.preventDefault();
    if (!pw) return setError('Digite a senha do bloco de notas.');
    setBusy(true);
    setError('');
    const key = await unlockVault(pw, vault);
    setBusy(false);
    if (!key) {
      setPw('');
      return setError('Senha incorreta.');
    }
    onUnlocked(key);
  }

  return (
    <VaultCard icon={Lock} title="Bloco de notas bloqueado">
      <p className="mb-5 text-center text-sm text-muted-foreground">Digite a senha do bloco de notas para ver suas anotações.</p>
      <form className="space-y-4" onSubmit={submit}>
        <Field label="Senha do bloco de notas">
          <PasswordInput value={pw} onChange={setPw} autoFocus autoComplete="current-password" />
        </Field>
        {error && <p className="text-sm font-medium text-destructive" role="alert">{error}</p>}
        <Button type="submit" className="h-11 w-full rounded-xl" loading={busy}>
          <KeyRound /> Desbloquear
        </Button>
        <button type="button" className="mx-auto block text-sm font-medium text-muted-foreground hover:text-primary" onClick={() => setResetOpen(true)}>
          Esqueci a senha do bloco de notas
        </button>
      </form>
      <ResetDialog open={resetOpen} onOpenChange={setResetOpen} />
    </VaultCard>
  );
}

function ResetDialog({ open, onOpenChange }: { open: boolean; onOpenChange: (o: boolean) => void }) {
  const qc = useQueryClient();
  const [pw, setPw] = useState('');
  const [confirmText, setConfirmText] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const ok = confirmText.trim().toUpperCase() === 'APAGAR';

  async function submit(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError('');
    try {
      await post('/private-notes/vault/reset', { password: pw });
      qc.removeQueries({ queryKey: ['private-notes'] });
      await qc.invalidateQueries({ queryKey: ['private-notes', 'vault'] });
      toast.success('Bloco de notas apagado. Crie uma nova senha para recomeçar.');
      onOpenChange(false);
    } catch (err) {
      setError(errMsg(err));
    } finally {
      setBusy(false);
    }
  }

  return (
    <Dialog open={open} onOpenChange={(o) => { onOpenChange(o); if (!o) { setPw(''); setConfirmText(''); setError(''); } }}>
      <DialogContent title="Apagar o bloco de notas e recomeçar" size="sm">
        <form className="space-y-4 p-5" onSubmit={submit}>
          <Warning>
            Sem a senha do bloco não há como ler as notas. Esta ação <strong>apaga todas as suas notas privadas</strong> para você criar uma nova senha. Não dá para desfazer.
          </Warning>
          <Field label="Senha da sua conta (a mesma do login)">
            <PasswordInput value={pw} onChange={setPw} autoComplete="current-password" />
          </Field>
          <Field label='Digite "APAGAR" para confirmar'>
            <Input value={confirmText} onChange={(e) => setConfirmText(e.target.value)} className="h-11 rounded-xl" />
          </Field>
          {error && <p className="text-sm font-medium text-destructive" role="alert">{error}</p>}
          <div className="flex justify-end gap-2">
            <Button type="button" variant="outline" onClick={() => onOpenChange(false)}>Cancelar</Button>
            <Button type="submit" variant="destructive" disabled={!ok || !pw} loading={busy}>
              <Trash2 /> Apagar tudo
            </Button>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  );
}

function Notebook({ cryptoKey, vault, onLock, onRekeyed }: { cryptoKey: CryptoKey; vault: Extract<VaultInfo, { exists: true }>; onLock: () => void; onRekeyed: (k: CryptoKey) => void }) {
  const qc = useQueryClient();
  const confirm = useConfirm();
  const enc = useQuery({ queryKey: ['private-notes', 'list'], queryFn: () => get<EncNote[]>('/private-notes'), staleTime: 0 });
  const [notes, setNotes] = useState<Note[] | null>(null);
  const [broken, setBroken] = useState(0);
  const [selected, setSelected] = useState<string | 'new' | null>(null);
  const [draft, setDraft] = useState<NoteContent>({ title: '', body: '' });
  const [saving, setSaving] = useState(false);
  const [q, setQ] = useState('');
  const [rekeyOpen, setRekeyOpen] = useState(false);

  // decifra a lista no navegador
  useEffect(() => {
    if (!enc.data) return;
    let alive = true;
    (async () => {
      const out: Note[] = [];
      let bad = 0;
      for (const n of enc.data) {
        try {
          out.push({ id: n.id, updatedAt: n.updatedAt, ...(await openNote(cryptoKey, n.ciphertext)) });
        } catch {
          bad++;
        }
      }
      if (alive) {
        setNotes(out);
        setBroken(bad);
      }
    })();
    return () => {
      alive = false;
    };
  }, [enc.data, cryptoKey]);

  // bloqueio automático por inatividade e ao esconder a aba por muito tempo
  const lastActivity = useRef(Date.now());
  useEffect(() => {
    const touch = () => (lastActivity.current = Date.now());
    const events = ['pointerdown', 'keydown', 'scroll'] as const;
    events.forEach((ev) => window.addEventListener(ev, touch, { passive: true }));
    const t = window.setInterval(() => {
      if (Date.now() - lastActivity.current > AUTO_LOCK_MS) {
        toast.info('Bloco de notas bloqueado por inatividade.');
        onLock();
      }
    }, 15_000);
    return () => {
      events.forEach((ev) => window.removeEventListener(ev, touch));
      window.clearInterval(t);
    };
  }, [onLock]);

  const current = selected && selected !== 'new' ? notes?.find((n) => n.id === selected) : undefined;
  const dirty = selected === 'new' ? !!(draft.title.trim() || draft.body.trim()) : !!current && (current.title !== draft.title || current.body !== draft.body);

  const filtered = useMemo(() => {
    const s = q.trim().toLowerCase();
    return (notes ?? []).filter((n) => !s || n.title.toLowerCase().includes(s) || n.body.toLowerCase().includes(s));
  }, [notes, q]);

  async function guardDirty() {
    if (!dirty) return true;
    return confirm({ title: 'Descartar alterações?', description: 'A nota aberta tem alterações que não foram salvas.', confirmText: 'Descartar', destructive: true });
  }
  async function open(id: string | 'new') {
    if (id === selected || !(await guardDirty())) return;
    setSelected(id);
    const n = id === 'new' ? null : notes?.find((x) => x.id === id);
    setDraft(n ? { title: n.title, body: n.body } : { title: '', body: '' });
  }

  const save = useCallback(async () => {
    if (!selected || saving) return;
    if (!draft.title.trim() && !draft.body.trim()) return toast.error('A nota está vazia.');
    setSaving(true);
    try {
      const ciphertext = await sealNote(cryptoKey, { title: draft.title.trim(), body: draft.body });
      if (selected === 'new') {
        const r = await post<{ id: string }>('/private-notes', { ciphertext });
        setSelected(r.id);
      } else {
        await put(`/private-notes/${selected}`, { ciphertext });
      }
      setDraft((d) => ({ ...d, title: d.title.trim() }));
      await qc.invalidateQueries({ queryKey: ['private-notes', 'list'] });
      toast.success('Nota salva.');
    } catch (err) {
      toast.error(errMsg(err));
    } finally {
      setSaving(false);
    }
  }, [selected, saving, draft, cryptoKey, qc]);

  // Ctrl+S / Cmd+S salva
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 's' && selected) {
        e.preventDefault();
        void save();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [save, selected]);

  async function remove() {
    if (!current) return;
    if (!(await confirm({ title: 'Excluir esta nota?', description: 'A nota será apagada definitivamente.', confirmText: 'Excluir', destructive: true }))) return;
    try {
      await del(`/private-notes/${current.id}`);
      setSelected(null);
      await qc.invalidateQueries({ queryKey: ['private-notes', 'list'] });
      toast.success('Nota excluída.');
    } catch (err) {
      toast.error(errMsg(err));
    }
  }

  const loading = enc.isLoading || (enc.data && !notes);

  return (
    <>
      <div className="mb-4 flex flex-wrap items-center gap-2">
        <div className="flex items-center gap-2 rounded-full bg-success/10 px-3 py-1 text-xs font-semibold text-success">
          <ShieldCheck className="h-3.5 w-3.5" /> Desbloqueado · bloqueia sozinho após 10 min sem uso
        </div>
        <Button variant="ghost" size="sm" className="ml-auto" onClick={() => setRekeyOpen(true)} disabled={!notes || broken > 0}>
          <KeyRound /> Alterar senha do bloco
        </Button>
      </div>
      {broken > 0 && (
        <div className="mb-4">
          <Warning>{broken} nota(s) não puderam ser abertas com esta chave e foram ocultadas.</Warning>
        </div>
      )}
      <div className="grid gap-4 lg:grid-cols-[320px_minmax(0,1fr)]">
        <Card className={cn('flex min-h-[420px] flex-col overflow-hidden', selected && 'hidden lg:flex')}>
          <div className="flex items-center gap-2 border-b p-3">
            <div className="relative flex-1">
              <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
              <Input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Buscar nas notas…" className="h-10 rounded-xl bg-muted/40 pl-9" aria-label="Buscar nas notas" />
            </div>
            <Button size="icon" onClick={() => open('new')} aria-label="Nova nota" className="h-10 w-10 rounded-xl">
              <Plus />
            </Button>
          </div>
          <div className="flex-1 overflow-y-auto scrollbar-thin">
            {loading ? (
              <p className="p-6 text-center text-sm text-muted-foreground">Abrindo notas…</p>
            ) : filtered.length === 0 ? (
              <div className="p-6 text-center text-sm text-muted-foreground">
                {q ? 'Nenhuma nota encontrada.' : 'Nenhuma nota ainda.'}
                {!q && (
                  <Button variant="link" className="mx-auto block" onClick={() => open('new')}>
                    Escrever a primeira nota
                  </Button>
                )}
              </div>
            ) : (
              <ul className="divide-y">
                {filtered.map((n) => (
                  <li key={n.id}>
                    <button
                      type="button"
                      onClick={() => open(n.id)}
                      className={cn('block w-full px-4 py-3 text-left transition-colors hover:bg-brand-50 dark:hover:bg-accent', selected === n.id && 'bg-brand-50 dark:bg-accent')}
                    >
                      <p className={cn('truncate text-sm font-semibold', selected === n.id && 'text-primary')}>{n.title || 'Sem título'}</p>
                      <p className="mt-0.5 truncate text-xs text-muted-foreground">{n.body.replace(/\s+/g, ' ').slice(0, 90) || '—'}</p>
                      <p className="mt-1 text-[11px] text-muted-foreground/80">{formatDateTime(n.updatedAt)}</p>
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </div>
        </Card>

        <Card className={cn('flex min-h-[420px] flex-col overflow-hidden', !selected && 'hidden lg:flex')}>
          {!selected ? (
            <div className="flex flex-1 flex-col items-center justify-center p-8 text-center">
              <LockKeyhole className="mb-3 h-10 w-10 text-muted-foreground/50" />
              <p className="font-medium">Selecione uma nota ou crie uma nova</p>
              <p className="mt-1 max-w-sm text-sm text-muted-foreground">O conteúdo é criptografado no seu navegador antes de ser salvo. Atalho para salvar: Ctrl+S.</p>
              <Button className="mt-4" onClick={() => open('new')}>
                <Plus /> Nova nota
              </Button>
            </div>
          ) : (
            <>
              <div className="flex items-center gap-2 border-b p-3">
                <Button variant="ghost" size="icon-sm" className="lg:hidden" aria-label="Voltar para a lista" onClick={async () => (await guardDirty()) && setSelected(null)}>
                  <ArrowLeft />
                </Button>
                <span className="text-xs text-muted-foreground">
                  {selected === 'new' ? 'Nova nota' : current ? `Atualizada em ${formatDateTime(current.updatedAt)}` : ''}
                  {dirty && <span className="ml-2 font-semibold text-warning">• não salva</span>}
                </span>
                <div className="ml-auto flex gap-2">
                  {current && (
                    <Button variant="ghost" size="sm" onClick={remove} className="text-destructive hover:text-destructive">
                      <Trash2 /> Excluir
                    </Button>
                  )}
                  <Button size="sm" onClick={save} loading={saving} disabled={!dirty}>
                    <Save /> Salvar
                  </Button>
                </div>
              </div>
              <div className="flex flex-1 flex-col gap-3 p-4">
                <Input
                  value={draft.title}
                  onChange={(e) => setDraft((d) => ({ ...d, title: e.target.value }))}
                  placeholder="Título"
                  maxLength={200}
                  aria-label="Título da nota"
                  className="h-auto border-0 px-0 font-display text-xl font-bold shadow-none focus-visible:ring-0"
                  autoFocus={selected === 'new'}
                />
                <Textarea
                  value={draft.body}
                  onChange={(e) => setDraft((d) => ({ ...d, body: e.target.value }))}
                  placeholder="Escreva sua anotação confidencial…"
                  aria-label="Texto da nota"
                  className="min-h-[320px] flex-1 resize-none border-0 px-0 leading-relaxed shadow-none focus-visible:ring-0"
                />
              </div>
            </>
          )}
        </Card>
      </div>
      <RekeyDialog open={rekeyOpen} onOpenChange={setRekeyOpen} vault={vault} notes={notes ?? []} onDone={onRekeyed} />
    </>
  );
}

function RekeyDialog({
  open,
  onOpenChange,
  vault,
  notes,
  onDone,
}: {
  open: boolean;
  onOpenChange: (o: boolean) => void;
  vault: Extract<VaultInfo, { exists: true }>;
  notes: Note[];
  onDone: (k: CryptoKey) => void;
}) {
  const qc = useQueryClient();
  const [cur, setCur] = useState('');
  const [pw, setPw] = useState('');
  const [pw2, setPw2] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  async function submit(e: FormEvent) {
    e.preventDefault();
    setError('');
    if (pw.length < MIN_PASSWORD) return setError(`A nova senha precisa ter pelo menos ${MIN_PASSWORD} caracteres.`);
    if (pw !== pw2) return setError('As novas senhas não conferem.');
    setBusy(true);
    try {
      if (!(await unlockVault(cur, vault))) return setError('Senha atual incorreta.');
      // recifra as notas salvas (versão do servidor) com a chave nova
      const { key, vault: nv } = await newVault(pw);
      const payload = await Promise.all(notes.map(async (n) => ({ id: n.id, ciphertext: await sealNote(key, { title: n.title, body: n.body }) })));
      await put('/private-notes/vault', { ...nv, notes: payload });
      await qc.invalidateQueries({ queryKey: ['private-notes'] });
      onDone(key);
      onOpenChange(false);
      toast.success('Senha do bloco de notas alterada.');
    } catch (err) {
      setError(errMsg(err));
    } finally {
      setBusy(false);
    }
  }

  return (
    <Dialog open={open} onOpenChange={(o) => { onOpenChange(o); if (!o) { setCur(''); setPw(''); setPw2(''); setError(''); } }}>
      <DialogContent title="Alterar senha do bloco de notas" size="sm">
        <form className="space-y-4 p-5" onSubmit={submit}>
          <Field label="Senha atual do bloco">
            <PasswordInput value={cur} onChange={setCur} autoComplete="current-password" autoFocus />
          </Field>
          <Field label="Nova senha" hint={`Mínimo de ${MIN_PASSWORD} caracteres`}>
            <PasswordInput value={pw} onChange={setPw} autoComplete="new-password" />
          </Field>
          <Field label="Repita a nova senha">
            <PasswordInput value={pw2} onChange={setPw2} autoComplete="new-password" />
          </Field>
          <p className="text-xs text-muted-foreground">Alterações não salvas na nota aberta não entram na troca: salve antes.</p>
          {error && <p className="text-sm font-medium text-destructive" role="alert">{error}</p>}
          <div className="flex justify-end gap-2">
            <Button type="button" variant="outline" onClick={() => onOpenChange(false)}>Cancelar</Button>
            <Button type="submit" loading={busy}>Alterar senha</Button>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  );
}
