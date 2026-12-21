-- Marca renomeada: "Firmus" → "Firmos" (empresas que gravaram o nome antigo)
UPDATE "Tenant" SET "systemName" = 'Firmos Atlas' WHERE "systemName" = 'Firmus Atlas';
