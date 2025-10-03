-- Migración para corregir esquema y agregar columnas faltantes

-- 1. Agregar columna fact_count a participants si no existe
ALTER TABLE public.participants 
ADD COLUMN IF NOT EXISTS fact_count int NOT NULL DEFAULT 0;

-- 2. Verificar que facts tenga room_id (debe estar ya según el schema original)
-- Si no existe, la agregamos:
ALTER TABLE public.facts 
ADD COLUMN IF NOT EXISTS room_id uuid;

-- Si la columna se acaba de crear, necesitamos agregarle la foreign key:
DO $$ 
BEGIN
  -- Solo agregar la constraint si no existe
  IF NOT EXISTS (
    SELECT 1 FROM information_schema.table_constraints 
    WHERE constraint_name = 'facts_room_id_fkey' 
    AND table_name = 'facts'
  ) THEN
    ALTER TABLE public.facts 
    ADD CONSTRAINT facts_room_id_fkey 
    FOREIGN KEY (room_id) REFERENCES public.rooms(id) ON DELETE CASCADE;
  END IF;
END $$;

-- 3. Actualizar room_id en facts existentes si está null
UPDATE public.facts 
SET room_id = p.room_id
FROM public.participants p
WHERE facts.participant_id = p.id 
AND facts.room_id IS NULL;

-- 4. Hacer room_id NOT NULL después de poblarlo
ALTER TABLE public.facts 
ALTER COLUMN room_id SET NOT NULL;

-- 5. Actualizar fact_count basado en facts existentes
UPDATE public.participants 
SET fact_count = (
  SELECT COUNT(*) 
  FROM public.facts 
  WHERE facts.participant_id = participants.id
);

-- 6. Crear índices si no existen
CREATE INDEX IF NOT EXISTS idx_participants_room_id ON public.participants(room_id);
CREATE INDEX IF NOT EXISTS idx_facts_room_id ON public.facts(room_id);
CREATE INDEX IF NOT EXISTS idx_facts_participant_id ON public.facts(participant_id);