# Configuración de Supabase para Coffee Game

## 📋 Pasos para configurar Supabase

### 1. Crear proyecto en Supabase
1. Ve a [supabase.com](https://supabase.com/dashboard)
2. Crea una nueva organización (si no tienes una)
3. Crea un nuevo proyecto
4. Espera a que se inicialice (2-3 minutos)

### 2. Configurar variables de entorno
1. En tu proyecto de Supabase, ve a `Settings > API`
2. Copia la `URL` y `anon/public key`
3. Reemplaza en tu archivo `.env.local`:

```bash
NEXT_PUBLIC_SUPABASE_URL=https://tu-proyecto.supabase.co
NEXT_PUBLIC_SUPABASE_ANON_KEY=eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9...
```

### 3. Ejecutar el schema SQL
1. Ve a `SQL Editor` en tu dashboard de Supabase
2. Crea una nueva query
3. Copia y pega el siguiente código SQL:

## � Migración para agregar fact_count

Si ya tienes la base de datos creada, ejecuta esta migración en el SQL Editor de Supabase:

```sql
-- Agregar columna fact_count a participants si no existe
ALTER TABLE public.participants 
ADD COLUMN IF NOT EXISTS fact_count int NOT NULL DEFAULT 0;

-- Actualizar fact_count basado en facts existentes
UPDATE public.participants 
SET fact_count = (
  SELECT COUNT(*) 
  FROM public.facts 
  WHERE facts.participant_id = participants.id
);
```

## �🗄️ Schema de Base de Datos

```sql
-- ROOMS: ajustes y estado global de la sala
CREATE TABLE public.rooms (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  code text UNIQUE NOT NULL, -- ej: 6 letras
  owner_id uuid, -- participant.id del owner (nullable inicialmente)
  status text NOT NULL DEFAULT 'lobby', -- lobby | collecting | playing | reveal | finished
  facts_per_user int NOT NULL DEFAULT 3,
  answer_seconds int NOT NULL DEFAULT 20,
  current_round_index int NOT NULL DEFAULT 0,
  current_round_started_at timestamptz,
  created_at timestamptz DEFAULT now()
);

-- PARTICIPANTS: jugadores por sala
CREATE TABLE public.participants (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  room_id uuid NOT NULL REFERENCES public.rooms(id) ON DELETE CASCADE,
  name text NOT NULL,
  is_owner boolean NOT NULL DEFAULT false,
  ready boolean NOT NULL DEFAULT false,
  fact_count int NOT NULL DEFAULT 0,
  score int NOT NULL DEFAULT 0,
  created_at timestamptz DEFAULT now()
);
CREATE INDEX ON public.participants(room_id);

-- FACTS: datos aportados por jugador
CREATE TABLE public.facts (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  room_id uuid NOT NULL REFERENCES public.rooms(id) ON DELETE CASCADE,
  participant_id uuid NOT NULL REFERENCES public.participants(id) ON DELETE CASCADE,
  text text NOT NULL,
  created_at timestamptz DEFAULT now()
);
CREATE INDEX ON public.facts(room_id);

-- ROUNDS: mazo mezclado (1 ronda = 1 fact)
CREATE TABLE public.rounds (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  room_id uuid NOT NULL REFERENCES public.rooms(id) ON DELETE CASCADE,
  fact_id uuid NOT NULL REFERENCES public.facts(id) ON DELETE CASCADE,
  order_index int NOT NULL
);
CREATE UNIQUE INDEX ON public.rounds(room_id, order_index);

-- ANSWERS: respuesta de cada jugador por ronda
CREATE TABLE public.answers (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  room_id uuid NOT NULL REFERENCES public.rooms(id) ON DELETE CASCADE,
  round_id uuid NOT NULL REFERENCES public.rounds(id) ON DELETE CASCADE,
  responder_id uuid NOT NULL REFERENCES public.participants(id) ON DELETE CASCADE,
  guessed_id uuid NOT NULL REFERENCES public.participants(id) ON DELETE CASCADE,
  is_correct boolean,
  created_at timestamptz DEFAULT now(),
  UNIQUE(room_id, round_id, responder_id)
);
CREATE INDEX ON public.answers(room_id);

-- RPC: función para incrementar score
CREATE OR REPLACE FUNCTION public.incr_score(participant_uuid uuid, delta int)
RETURNS void LANGUAGE sql AS $$
  UPDATE public.participants SET score = score + delta WHERE id = participant_uuid;
$$;

-- RLS: Políticas de seguridad (simplificadas para MVP)
ALTER TABLE public.rooms ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.participants ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.facts ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.rounds ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.answers ENABLE ROW LEVEL SECURITY;

-- Políticas permisivas para MVP (en producción afinar más)
CREATE POLICY "rooms_policy" ON public.rooms FOR ALL USING (true);
CREATE POLICY "participants_policy" ON public.participants FOR ALL USING (true);
CREATE POLICY "facts_policy" ON public.facts FOR ALL USING (true);
CREATE POLICY "rounds_policy" ON public.rounds FOR ALL USING (true);
CREATE POLICY "answers_policy" ON public.answers FOR ALL USING (true);
```

### 4. Habilitar Realtime
1. Ve a `Database > Replication` en Supabase
2. Habilita Realtime para las siguientes tablas:
   - ✅ `rooms`
   - ✅ `participants` 
   - ✅ `facts`
   - ✅ `rounds`
   - ✅ `answers`

### 5. Verificar configuración
1. Ejecuta `npm run dev` en tu proyecto
2. Ve a `http://localhost:3000`
3. Intenta crear una sala
4. Si funciona, ¡listo! 🎉

## 🚀 Deploy en Vercel (opcional)

1. Sube tu código a GitHub
2. Conecta el repo en [vercel.com](https://vercel.com)
3. Añade las variables de entorno en Vercel:
   - `NEXT_PUBLIC_SUPABASE_URL`
   - `NEXT_PUBLIC_SUPABASE_ANON_KEY`
4. Deploy automático ✨

## 🔍 Troubleshooting

**Error: "No se puede conectar a Supabase"**
- Verifica que las variables de entorno estén bien configuradas
- Asegúrate de que el proyecto de Supabase esté activo

**Error: "Permission denied"**
- Verifica que RLS esté configurado y las políticas creadas
- Las políticas actuales son permisivas para desarrollo

**Error: "Table doesn't exist"**
- Asegúrate de haber ejecutado todo el schema SQL
- Verifica en Database > Tables que todas las tablas existan

## 📊 Estructura de datos

```
rooms (salas)
├── participants (jugadores)
├── facts (datos curiosos)
├── rounds (orden de preguntas)
└── answers (respuestas por ronda)
```

## 🎮 Flujo del juego

1. **Lobby**: Owner crea sala, jugadores se unen
2. **Collecting**: Cada jugador añade N facts
3. **Playing**: Preguntas en orden aleatorio con timer
4. **Reveal**: Mostrar respuestas correctas y puntos
5. **Finished**: Scoreboard final

¡Todo listo para jugar! 🎯