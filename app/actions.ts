'use server'

import { supabaseServer } from '@/lib/supabase-server'
import { generateRoomCode } from '@/lib/utils'

export async function createRoom({ ownerName }: { ownerName: string }) {
  console.log('🚀 Creating room for:', ownerName)
  
  const code = generateRoomCode()
  console.log('📝 Generated code:', code)
  
  try {
    // Crear sala
    console.log('🏠 Creating room...')
    const { data: room, error: roomError } = await supabaseServer
      .from('rooms')
      .insert({
        code,
        owner_id: null, // Usar null en lugar de string vacío para UUID
        status: 'lobby',
        facts_per_user: 3,
        answer_seconds: 20
      })
      .select()
      .single()

    if (roomError) {
      console.error('❌ Room creation error:', roomError)
      throw new Error(`Error creando sala: ${roomError.message}`)
    }

    console.log('✅ Room created:', room)

    // Crear participante
    console.log('👤 Creating participant...')
    const { data: participant, error: participantError } = await supabaseServer
      .from('participants')
      .insert({
        room_id: room.id,
        name: ownerName,
        is_owner: true,
        ready: false,
        score: 0
      })
      .select()
      .single()

    if (participantError) {
      console.error('❌ Participant creation error:', participantError)
      throw new Error(`Error creando participante: ${participantError.message}`)
    }

    console.log('✅ Participant created:', participant)

    // Actualizar room con el owner_id
    console.log('🔄 Updating room with owner_id...')
    const { error: updateError } = await supabaseServer
      .from('rooms')
      .update({ owner_id: participant.id })
      .eq('id', room.id)

    if (updateError) {
      console.error('❌ Room update error:', updateError)
      throw new Error(`Error actualizando sala: ${updateError.message}`)
    }

    console.log('✅ Room updated successfully')

    return { room: { ...room, owner_id: participant.id }, participant }
  } catch (error) {
    console.error('💥 Full error in createRoom:', error)
    throw error
  }
}

export async function joinRoom({ code, name }: { code: string; name: string }) {
  console.log('🚪 Joining room:', code, 'as:', name)
  
  try {
    // Buscar sala
    console.log('🔍 Finding room...')
    const { data: room, error: roomError } = await supabaseServer
      .from('rooms')
      .select('*')
      .eq('code', code.toUpperCase())
      .single()

    if (roomError || !room) {
      console.error('❌ Room not found:', roomError)
      throw new Error('Sala no encontrada')
    }

    console.log('✅ Room found:', room)

    // Verificar que no haya un participante con el mismo nombre
    console.log('👥 Checking for existing participant...')
    const { data: existingParticipant } = await supabaseServer
      .from('participants')
      .select('*')
      .eq('room_id', room.id)
      .eq('name', name)
      .single()

    if (existingParticipant) {
      console.error('❌ Participant already exists')
      throw new Error('Ya existe un participante con ese nombre')
    }

    console.log('✅ Name available')

    // Crear participante
    console.log('👤 Creating participant...')
    const { data: participant, error: participantError } = await supabaseServer
      .from('participants')
      .insert({
        room_id: room.id,
        name,
        is_owner: false,
        ready: false,
        score: 0
      })
      .select()
      .single()

    if (participantError) {
      console.error('❌ Participant creation error:', participantError)
      throw new Error(`Error uniéndose a la sala: ${participantError.message}`)
    }

    console.log('✅ Participant joined successfully:', participant)

    // Send broadcast notification to all clients in the room
    try {
      const broadcastResponse = await supabaseServer
        .channel(`room-${room.id}`)
        .send({
          type: 'broadcast',
          event: 'participant_joined',
          payload: {
            participant_id: participant.id,
            participant_name: participant.name,
            room_id: room.id,
            timestamp: new Date().toISOString()
          }
        })

      console.log('📡 Broadcast sent: participant_joined', broadcastResponse)
    } catch (broadcastError) {
      console.error('❌ Broadcast error:', broadcastError)
      // Don't throw error for broadcast failure, just log it
    }

    // Verify participant was created by doing a follow-up query
    const { data: verifyParticipant, error: verifyError } = await supabaseServer
      .from('participants')
      .select('*')
      .eq('id', participant.id)
      .single()

    if (verifyError) {
      console.error('❌ Verification error:', verifyError)
    } else {
      console.log('✅ Participant verified in database:', verifyParticipant)
    }

    return { room, participant }
  } catch (error) {
    console.error('💥 Full error in joinRoom:', error)
    throw error
  }
}

export async function generateGameRounds({ roomId }: { roomId: string }) {
  console.log('🎲 Generating game rounds for room:', roomId)
  
  try {
    // Get all facts for this room
    const { data: facts, error: factsError } = await supabaseServer
      .from('facts')
      .select('*')
      .eq('room_id', roomId)

    if (factsError) {
      console.error('❌ Error fetching facts:', factsError)
      throw new Error(`Error obteniendo datos: ${factsError.message}`)
    }

    if (!facts || facts.length === 0) {
      console.error('❌ No facts found for room:', roomId)
      throw new Error('No se encontraron datos para el juego. Asegúrate de que todos los participantes hayan agregado sus datos.')
    }

    console.log(`📝 Found ${facts.length} facts:`, facts.map(f => ({ id: f.id, text: f.text?.substring(0, 30) + '...' })))

    // Shuffle the facts to create random order
    const shuffledFacts = [...facts].sort(() => Math.random() - 0.5)
    console.log('🔀 Shuffled facts order')

    // Clear any existing rounds
    console.log('🧹 Clearing existing rounds...')
    const { error: deleteError } = await supabaseServer
      .from('rounds')
      .delete()
      .eq('room_id', roomId)

    if (deleteError) {
      console.error('❌ Error deleting existing rounds:', deleteError)
      // Don't fail here, continue anyway
    }

    // Create rounds
    const roundsToInsert = shuffledFacts.map((fact, index) => ({
      room_id: roomId,
      fact_id: fact.id,
      order_index: index
    }))

    console.log('📋 Inserting', roundsToInsert.length, 'rounds...')

    const { data: insertedRounds, error: roundsError } = await supabaseServer
      .from('rounds')
      .insert(roundsToInsert)
      .select()

    if (roundsError) {
      console.error('❌ Error creating rounds:', roundsError)
      throw new Error(`Error generando rondas del juego: ${roundsError.message}`)
    }

    console.log('✅ Rounds inserted successfully:', insertedRounds?.length || 0, 'rounds')

    // Update room to set current round and status
    console.log('🔄 Updating room status...')
    const { error: updateError } = await supabaseServer
      .from('rooms')
      .update({ 
        status: 'playing',
        current_round_index: 0,
        current_round_started_at: new Date().toISOString()
      })
      .eq('id', roomId)

    if (updateError) {
      console.error('❌ Error updating room:', updateError)
      throw new Error(`Error iniciando primera ronda: ${updateError.message}`)
    }

    console.log('✅ Game rounds generated successfully')
    return { success: true, totalRounds: shuffledFacts.length }
  } catch (error) {
    console.error('💥 Full error in generateGameRounds:', error)
    throw error
  }
}

export async function submitAnswer({ 
  roomId, 
  roundId, 
  responderId, 
  guessedId 
}: { 
  roomId: string
  roundId: string
  responderId: string
  guessedId: string
}) {
  console.log('📝 Submitting answer:', { roomId, roundId, responderId, guessedId })
  
  try {
    // Check if answer already exists
    const { data: existingAnswer } = await supabaseServer
      .from('answers')
      .select('*')
      .eq('room_id', roomId)
      .eq('round_id', roundId)
      .eq('responder_id', responderId)
      .single()

    if (existingAnswer) {
      throw new Error('Ya has respondido a esta pregunta')
    }

    // Get the fact to determine correct answer
    const { data: round, error: roundError } = await supabaseServer
      .from('rounds')
      .select(`
        *,
        facts (
          participant_id
        )
      `)
      .eq('id', roundId)
      .single()

    if (roundError || !round) {
      throw new Error('Ronda no encontrada')
    }

    const correctParticipantId = (round.facts as { participant_id: string }).participant_id
    const isCorrect = guessedId === correctParticipantId

    console.log(`🎯 Answer check: guessed=${guessedId}, correct=${correctParticipantId}, isCorrect=${isCorrect}`)

    // Submit answer
    const { error: answerError } = await supabaseServer
      .from('answers')
      .insert({
        room_id: roomId,
        round_id: roundId,
        responder_id: responderId,
        guessed_id: guessedId,
        is_correct: isCorrect
      })

    if (answerError) {
      console.error('❌ Error submitting answer:', answerError)
      throw new Error('Error enviando respuesta')
    }

    console.log('✅ Answer submitted to database')

    // If correct, calculate score based on position
    if (isCorrect) {
      console.log('🎯 Answer is correct, calculating score...')
      // Get count of correct answers submitted BEFORE this one for this round
      // Use created_at timestamp to ensure proper ordering
      const { data: correctAnswers, error: countError } = await supabaseServer
        .from('answers')
        .select('created_at')
        .eq('room_id', roomId)
        .eq('round_id', roundId)
        .eq('is_correct', true)
        .order('created_at', { ascending: true })

      if (countError) {
        console.error('❌ Error counting previous correct answers:', countError)
      }

      // Calculate points based on order of correct answers
      let points = 0
      const answerPosition = (correctAnswers?.length || 0) + 1 // +1 for this answer
      
      console.log(`📊 Answer position for correct answer: ${answerPosition}`)
      
      switch (answerPosition) {
        case 1:
          points = 10 // First correct answer
          break
        case 2:
          points = 8  // Second correct answer
          break
        case 3:
          points = 5  // Third correct answer
          break
        default:
          points = 4  // Fourth and beyond correct answers
          break
      }

      // Get current score
      const { data: participant, error: getScoreError } = await supabaseServer
        .from('participants')
        .select('score')
        .eq('id', responderId)
        .single()

      if (getScoreError) {
        console.error('❌ Error getting current score:', getScoreError)
        // Try to continue with 0 score as fallback
        const { error: scoreError } = await supabaseServer
          .from('participants')
          .update({ score: points })
          .eq('id', responderId)

        if (scoreError) {
          console.error('❌ Error setting initial score:', scoreError)
        } else {
          console.log(`✅ Score set to: ${points} points (position ${answerPosition})`)
        }
      } else {
        // Update score - ensure we handle null scores
        const currentScore = participant.score || 0
        const newScore = currentScore + points
        const { error: scoreError } = await supabaseServer
          .from('participants')
          .update({ score: newScore })
          .eq('id', responderId)

        if (scoreError) {
          console.error('❌ Error updating score:', scoreError)
        } else {
          console.log(`✅ Score updated: +${points} points (position ${answerPosition}), total: ${newScore}`)
        }
      }
    }

    console.log('✅ Answer submitted successfully')
    return { success: true, isCorrect, correctParticipantId }
  } catch (error) {
    console.error('💥 Full error in submitAnswer:', error)
    throw error
  }
}

export async function nextRound({ roomId }: { roomId: string }) {
  console.log('⏭️ Moving to next round for room:', roomId)
  
  try {
    // Get current room state
    const { data: room, error: roomError } = await supabaseServer
      .from('rooms')
      .select('current_round_index')
      .eq('id', roomId)
      .single()

    if (roomError || !room) {
      throw new Error('Sala no encontrada')
    }

    // Get total rounds
    const { count: totalRounds, error: countError } = await supabaseServer
      .from('rounds')
      .select('*', { count: 'exact', head: true })
      .eq('room_id', roomId)

    if (countError || totalRounds === null) {
      throw new Error('Error contando rondas')
    }

    const nextRoundIndex = room.current_round_index + 1

    if (nextRoundIndex >= totalRounds) {
      // Game finished
      const { error: finishError } = await supabaseServer
        .from('rooms')
        .update({ 
          status: 'finished',
          current_round_started_at: null
        })
        .eq('id', roomId)

      if (finishError) {
        throw new Error('Error finalizando juego')
      }

      return { gameFinished: true }
    } else {
      // Move to next round (but don't start timer yet)
      const { error: updateError } = await supabaseServer
        .from('rooms')
        .update({ 
          current_round_index: nextRoundIndex,
          current_round_started_at: null // Will be set when broadcast is sent
        })
        .eq('id', roomId)

      if (updateError) {
        throw new Error('Error avanzando a siguiente ronda')
      }

      return { gameFinished: false, nextRoundIndex }
    }
  } catch (error) {
    console.error('💥 Full error in nextRound:', error)
    throw error
  }
}

export async function startRoundTimer({ roomId }: { roomId: string }) {
  try {
    console.log('⏱️ Starting round timer for room:', roomId)
    
    const { error: updateError } = await supabaseServer
      .from('rooms')
      .update({ 
        current_round_started_at: new Date().toISOString()
      })
      .eq('id', roomId)

    if (updateError) {
      console.error('❌ Error starting round timer:', updateError)
      throw new Error('Error iniciando el timer de la ronda')
    }

    console.log('✅ Round timer started successfully')
    return { success: true }
  } catch (error) {
    console.error('💥 Error in startRoundTimer:', error)
    throw error
  }
}

export async function submitFact(participantId: string, fact: string) {
  try {
    console.log('📝 Submitting fact for participant:', participantId, 'fact:', fact)
    
    // Get participant's room_id first
    const { data: participant, error: participantError } = await supabaseServer
      .from('participants')
      .select('room_id, fact_count')
      .eq('id', participantId)
      .single()

    if (participantError || !participant) {
      console.error('❌ Error getting participant info:', participantError)
      return { success: false, error: 'Error al obtener información del participante' }
    }

    console.log('👤 Participant info:', participant)

    // Insert the fact with room_id
    const { error: factError } = await supabaseServer
      .from('facts')
      .insert({
        room_id: participant.room_id,
        participant_id: participantId,
        text: fact
      })

    if (factError) {
      console.error('❌ Error inserting fact:', factError)
      return { success: false, error: 'Error al guardar el dato curioso' }
    }

    console.log('✅ Fact inserted successfully')

    // Update participant fact count
    const { error: updateError } = await supabaseServer
      .from('participants')
      .update({ fact_count: participant.fact_count + 1 })
      .eq('id', participantId)

    if (updateError) {
      console.error('❌ Error updating fact count:', updateError)
      return { success: false, error: 'Error al actualizar contador' }
    }

    console.log('✅ Fact count updated to:', participant.fact_count + 1)

    // Send broadcast notification
    try {
      await supabaseServer
        .channel(`collect_${participant.room_id}`)
        .send({
          type: 'broadcast',
          event: 'fact_added',
          payload: { participantId, fact }
        })
      console.log('📡 Broadcast sent successfully')
    } catch (broadcastError) {
      console.error('❌ Error sending broadcast:', broadcastError)
      // Don't fail the operation for broadcast errors
    }

    return { success: true }
  } catch (error) {
    console.error('💥 Error in submitFact:', error)
    return { success: false, error: 'Error interno del servidor' }
  }
}

export async function checkRoomExists(code: string) {
  try {
    console.log('🔍 Checking room exists for code:', code)
    
    const { data: room, error } = await supabaseServer
      .from('rooms')
      .select('id, code, status, facts_per_user, answer_seconds, current_round_index')
      .eq('code', code)
      .single()

    if (error) {
      console.error('❌ Error checking room:', error)
      return null
    }

    console.log('✅ Room found:', room)
    return room
  } catch (error) {
    console.error('💥 Error in checkRoomExists:', error)
    return null
  }
}

// Función para inicializar scores de participantes que no los tienen
export async function initializeMissingScores({ roomId }: { roomId: string }) {
  console.log('🔧 Initializing missing scores for room:', roomId)
  
  try {
    // Encontrar participantes sin score o con score null
    const { data: participants, error: getError } = await supabaseServer
      .from('participants')
      .select('id, name, score')
      .eq('room_id', roomId)
      .is('score', null)

    if (getError) {
      console.error('❌ Error getting participants:', getError)
      return
    }

    if (participants && participants.length > 0) {
      console.log(`🔧 Found ${participants.length} participants without scores`)
      
      // Actualizar todos los participantes sin score
      const { error: updateError } = await supabaseServer
        .from('participants')
        .update({ score: 0 })
        .eq('room_id', roomId)
        .is('score', null)

      if (updateError) {
        console.error('❌ Error initializing scores:', updateError)
      } else {
        console.log(`✅ Initialized scores for ${participants.length} participants`)
      }
    } else {
      console.log('✅ All participants already have scores initialized')
    }
  } catch (error) {
    console.error('💥 Error in initializeMissingScores:', error)
  }
}