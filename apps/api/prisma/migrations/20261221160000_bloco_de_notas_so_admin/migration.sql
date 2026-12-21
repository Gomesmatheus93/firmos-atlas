-- Bloco de notas privado passa a ser exclusivo do perfil Administrador (sem liberação por usuário)
ALTER TABLE "User" DROP COLUMN "privateNotesEnabled";
