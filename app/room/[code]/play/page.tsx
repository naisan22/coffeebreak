"use client"

import { useState, useEffect, useCallback, use } from "react"
import { useRouter } from "next/navigation"
import { Coffee, LogOut } from "lucide-react"
import { Button } from "@/components/ui/button"
import { Card, CardContent } from "@/components/ui/card"
import { Progress } from "@/components/ui/progress"
import { supabase } from "@/lib/supabase-client"
import { generateGameRounds, submitAnswer, initializeMissingScores } from "@/app/actions"

interface Room {
  id: string
  code: string
  owner_id: string | null
  answer_seconds: number
  status: string
  current_round_index: number
  current_round_started_at: string | null
}

interface Participant {
  id: string
  name: string
  is_owner: boolean
}

interface Round {
  id: string
  fact_id: string
  order_index: number
  facts: {
    text: string
    participant_id: string
  }
}

interface GamePlayer {
  id: string
  name: string
}

export default function GameplayPage({ params }: { params: Promise<{ code: string }> }) {
  const router = useRouter()
  const resolvedParams = use(params)
  const roomCode = resolvedParams.code.toUpperCase()

  // State management
  const [room, setRoom] = useState<Room | null>(null)
  const [currentUser, setCurrentUser] = useState<Participant | null>(null)
  const [currentRound, setCurrentRound] = useState<Round | null>(null)
  const [participants, setParticipants] = useState<GamePlayer[]>([])
  const [selectedPlayer, setSelectedPlayer] = useState<string | null>(null)
  const [timeLeft, setTimeLeft] = useState(20)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [submittingAnswer, setSubmittingAnswer] = useState(false)
  const [navigatingToReveal, setNavigatingToReveal] = useState(false)
  const [totalRounds, setTotalRounds] = useState<number>(0)

  const loadCurrentRound = useCallback(async (roomData: Room) => {
    try {
      console.log("Loading round for room:", roomData.id, "round index:", roomData.current_round_index)
      
      // Load total rounds count
      const { data: allRounds, error: allRoundsError } = await supabase
        .from('rounds')
        .select('order_index')
        .eq('room_id', roomData.id)
        .order('order_index')
      
      if (!allRoundsError && allRounds) {
        setTotalRounds(allRounds.length)
      }
      
      const { data: roundData, error: roundError } = await supabase
        .from('rounds')
        .select(`
          id,
          fact_id,
          order_index,
          facts (
            text,
            participant_id
          )
        `)
        .eq('room_id', roomData.id)
        .eq('order_index', roomData.current_round_index)

      console.log("Round query result:", { roundData, roundError })

      if (roundError) {
        console.error("Error loading round:", roundError)
        setError("Error cargando la ronda actual")
        return
      }

      if (!roundData || roundData.length === 0) {
        console.error("No round found for index:", roomData.current_round_index)
        
        // Try to get total rounds to see what's available
        const { data: allRounds, error: allRoundsError } = await supabase
          .from('rounds')
          .select('order_index')
          .eq('room_id', roomData.id)
          .order('order_index')
        
        console.log("Available rounds:", allRounds, "Error:", allRoundsError)
        
        setError("No se encontró la ronda actual")
        return
      }

      const roundItem = roundData[0]
      const factsData = Array.isArray(roundItem.facts) ? roundItem.facts[0] : roundItem.facts
      setCurrentRound({
        ...roundItem,
        facts: factsData || { text: '', participant_id: '' }
      } as Round)

      // Set timer based on room config and round start time
      if (roomData.current_round_started_at) {
        const startTime = new Date(roomData.current_round_started_at).getTime()
        const now = Date.now()
        const elapsed = Math.floor((now - startTime) / 1000)
        const remaining = Math.max(0, roomData.answer_seconds - elapsed)
        console.log('⏱️ Timer calculation:', {
          startTime: roomData.current_round_started_at,
          elapsed,
          remaining,
          totalSeconds: roomData.answer_seconds
        })
        setTimeLeft(remaining)
      } else {
        console.log('⏱️ Round not started yet, using full time')
        setTimeLeft(roomData.answer_seconds)
      }

    } catch (err) {
      console.error("Error loading current round:", err)
      setError("Error cargando la ronda")
    }
  }, [])

  const checkTimeExpired = useCallback(async () => {
    if (!room || !currentRound || navigatingToReveal || timeLeft > 0) return

    try {
      console.log('⏰ Time expired!')
      
      // Prevent multiple navigation attempts
      setNavigatingToReveal(true)
      
      // Check if this is the last round
      const isLastRound = totalRounds > 0 && (room.current_round_index + 1) === totalRounds
      
      console.log('🔍 Round check:', {
        current_round_index: room.current_round_index,
        totalRounds: totalRounds,
        displayRound: (room.current_round_index || 0) + 1,
        calculation: `(${room.current_round_index} + 1) === ${totalRounds}`,
        result: isLastRound
      })
      
      if (isLastRound) {
        console.log('🏁 Last round - going directly to results!')
        // Send broadcast to ALL participants to navigate to results
        const channel = supabase.channel(`room-${roomCode}-navigation`)
        await channel.subscribe()
        
        await channel.send({
          type: 'broadcast',
          event: 'room_update',
          payload: { type: 'game_finished' }
        })
        
        console.log('📡 Broadcast sent, navigating to results...')
        
        // Navigate to results page
        router.push(`/room/${roomCode}/results`)
        
        // Clean up channel
        supabase.removeChannel(channel)
      } else {
        console.log('📊 Broadcasting reveal_time to ALL participants...')
        // Send broadcast to ALL participants to navigate to reveal
        const channel = supabase.channel(`room-${roomCode}-navigation`)
        await channel.subscribe()
        
        await channel.send({
          type: 'broadcast',
          event: 'room_update',
          payload: { type: 'reveal_time' }
        })
        
        console.log('📡 Broadcast sent, navigating to reveal...')
        
        // Navigate to reveal page
        router.push(`/room/${roomCode}/reveal`)
        
        // Clean up channel
        supabase.removeChannel(channel)
      }
      
    } catch (err) {
      console.error("Error navigating:", err)
    }
  }, [room, currentRound, timeLeft, router, roomCode, navigatingToReveal, totalRounds])

  // Load initial game data
  useEffect(() => {
    const loadGameData = async () => {
      try {
        const storedUserData = localStorage.getItem('coffeegame_participant')
        if (!storedUserData) {
          setError("No se encontró información del usuario")
          setTimeout(() => router.push("/"), 2000)
          return
        }

        const userData = JSON.parse(storedUserData)
        setCurrentUser(userData)

        const { data: roomData, error: roomError } = await supabase
          .from('rooms')
          .select('*')
          .eq('code', roomCode)
          .single()

        if (roomError || !roomData) {
          setError("Sala no encontrada")
          setTimeout(() => router.push("/"), 2000)
          return
        }

        // Initialize missing scores for all participants
        try {
          await initializeMissingScores({ roomId: roomData.id })
        } catch (err) {
          console.warn("Could not initialize missing scores:", err)
          // Continue anyway, this is not critical
        }

        if (roomData.status === 'collecting') {
          if (userData.is_owner) {
            console.log("Generating game rounds...")
            try {
              await generateGameRounds({ roomId: roomData.id })
              // Reload room data after generating rounds
              const { data: updatedRoom, error: updateError } = await supabase
                .from('rooms')
                .select('*')
                .eq('id', roomData.id)
                .single()
              
              if (updateError || !updatedRoom) {
                setError("Error actualizando estado de la sala")
                return
              }
              
              setRoom(updatedRoom)
              await loadCurrentRound(updatedRoom)
            } catch (err) {
              console.error("Error generating rounds:", err)
              setError("Error generando rondas del juego")
              return
            }
          } else {
            setError("El owner está preparando el juego...")
            return
          }
        } else if (roomData.status === 'finished') {
          router.push(`/room/${roomCode}/results`)
          return
        } else if (roomData.status !== 'playing') {
          setError("El juego no está activo")
          return
        } else {
          setRoom(roomData)
          await loadCurrentRound(roomData)
        }

        const { data: participantsData, error: participantsError } = await supabase
          .from('participants')
          .select('id, name')
          .eq('room_id', roomData.id)

        if (participantsError) {
          console.error("Error loading participants:", participantsError)
        } else {
          // Include ALL participants in the list - filtering will be done in UI
          setParticipants(participantsData)
        }

        // Only load current round if room is in playing state
        if (roomData.status === 'playing') {
          await loadCurrentRound(roomData)
        }
        
        setLoading(false)
      } catch (err) {
        console.error("Error loading game data:", err)
        setError("Error al cargar el juego")
        setLoading(false)
      }
    }

    loadGameData()
  }, [roomCode, router, loadCurrentRound])

  // Timer countdown
  useEffect(() => {
    if (timeLeft > 0) {
      const timer = setTimeout(() => setTimeLeft(timeLeft - 1), 1000)
      return () => clearTimeout(timer)
    } else if (timeLeft === 0) {
      // Time's up, navigate ALL participants to reveal
      setTimeout(() => {
        checkTimeExpired()
      }, 1000)
    }
  }, [timeLeft, checkTimeExpired])

  // Timer-only navigation - no periodic checks needed

  // Real-time updates
  useEffect(() => {
    if (!room) return

    const channel = supabase
      .channel(`game-${room.id}`)
      .on(
        'postgres_changes',
        {
          event: 'UPDATE',
          schema: 'public',
          table: 'rooms',
          filter: `id=eq.${room.id}`
        },
        (payload) => {
          const newRoom = payload.new as Room
          setRoom(newRoom)
          
          if (newRoom.status === 'finished') {
            router.push(`/room/${roomCode}/results`)
          } else if (newRoom.current_round_index !== room.current_round_index) {
            loadCurrentRound(newRoom)
            setSelectedPlayer(null)
          }
        }
      )
      .subscribe()

    return () => {
      supabase.removeChannel(channel)
    }
  }, [room, roomCode, router, loadCurrentRound])

  // Subscribe to broadcast updates for navigation (early subscription using roomCode)
  useEffect(() => {
    console.log('📡 Subscribing to broadcast navigation for room code:', roomCode)
    
    const channel = supabase
      .channel(`room-${roomCode}-navigation`)
      .on('broadcast', { event: 'room_update' }, async (payload) => {
        console.log('📡 Broadcast received in play:', payload)
        
        if (payload.payload?.type === 'next_round') {
          console.log('🚀 Next round broadcast received, reloading page...')
          // Reload the page to get the new round
          window.location.reload()
        } else if (payload.payload?.type === 'game_finished') {
          console.log('🏁 Game finished broadcast received, navigating to results...')
          // Navigate to results page
          router.push(`/room/${roomCode}/results`)
        }
      })
      .subscribe((status) => {
        console.log('📡 Broadcast subscription status:', status)
      })

    return () => {
      console.log('📡 Unsubscribing from broadcast navigation')
      supabase.removeChannel(channel)
    }
  }, [roomCode, router])

  const handleSelectPlayer = async (playerId: string) => {
    if (!selectedPlayer && currentRound && currentUser) {
      setSelectedPlayer(playerId)
      setSubmittingAnswer(true)

      try {
        await submitAnswer({
          roomId: room!.id,
          roundId: currentRound.id,
          responderId: currentUser.id,
          guessedId: playerId
        })

        // Answer submitted successfully - wait for timer to expire

      } catch (err) {
        console.error("Error submitting answer:", err)
        setError("Error enviando respuesta")
        setSelectedPlayer(null)
      } finally {
        setSubmittingAnswer(false)
      }
    }
  }

  const handleExit = () => {
    localStorage.removeItem('coffeegame_participant')
    router.push("/")
  }

  const progressPercentage = room ? (timeLeft / room.answer_seconds) * 100 : 0

  if (loading) {
    return (
      <div className="min-h-screen bg-background flex items-center justify-center">
        <div className="text-center">
          <Coffee className="h-8 w-8 text-primary mx-auto mb-4 animate-pulse" />
          <p className="text-muted-foreground">Cargando juego...</p>
        </div>
      </div>
    )
  }

  if (error) {
    return (
      <div className="min-h-screen bg-background flex items-center justify-center">
        <div className="text-center">
          <p className="text-destructive mb-4">{error}</p>
          <Button onClick={() => router.push("/")} variant="outline">
            Volver al inicio
          </Button>
        </div>
      </div>
    )
  }

  if (!room || !currentRound) {
    return (
      <div className="min-h-screen bg-background flex items-center justify-center">
        <div className="text-center">
          <Coffee className="h-8 w-8 text-primary mx-auto mb-4 animate-pulse" />
          <p className="text-muted-foreground">Preparando ronda...</p>
        </div>
      </div>
    )
  }

  return (
    <div className="min-h-screen bg-background flex flex-col">
      {/* Header */}
      <header className="border-b bg-card">
        <div className="container mx-auto px-4 py-4 flex items-center justify-between max-w-4xl">
          <div className="flex items-center gap-3">
            <Coffee className="h-6 w-6 text-primary" />
            <div>
              <h1 className="text-lg font-semibold text-foreground">Sala {roomCode}</h1>
              <p className="text-sm text-muted-foreground">¿De quién es este dato?</p>
            </div>
          </div>
          <Button variant="ghost" size="sm" onClick={handleExit}>
            <LogOut className="h-4 w-4 mr-2" />
            Salir
          </Button>
        </div>
      </header>

      {/* Main Content */}
      <main className="flex-1 container mx-auto px-4 py-8 max-w-4xl">
        <div className="space-y-6">
          {/* Round Info and Timer */}
          <div className="flex items-center justify-between">
            <p className="text-sm text-muted-foreground">
              Ronda {(room.current_round_index || 0) + 1}{totalRounds > 0 ? `/${totalRounds}` : ''}
            </p>
            <div className="flex items-center gap-2">
              <span className={`text-2xl font-bold ${timeLeft <= 5 ? "text-destructive" : "text-primary"}`}>
                {timeLeft}s
              </span>
            </div>
          </div>

          {/* Fun Fact Card */}
          <Card className="border-2 border-primary/20 bg-gradient-to-br from-card to-primary/5">
            <CardContent className="p-8 text-center">
              <p className="text-2xl md:text-3xl font-semibold text-foreground leading-relaxed">
                &ldquo;{currentRound.facts.text}&rdquo;
              </p>
            </CardContent>
          </Card>

          {/* Instructions */}
          <div className="text-center">
            <p className="text-sm text-muted-foreground">
              Selecciona una persona. No podrás cambiar tu respuesta.
            </p>
          </div>

          {/* Player Options Grid */}
          <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-4 gap-3">
            {participants.map((player) => {
              const isCurrentUser = player.id === currentUser?.id
              const isFactOwner = currentUser?.id === currentRound?.facts.participant_id
              const isDisabled = !!selectedPlayer || submittingAnswer || isCurrentUser || isFactOwner
              
              return (
                <Button
                  key={player.id}
                  variant={selectedPlayer === player.id ? "default" : "outline"}
                  className={`h-auto py-4 px-4 text-base font-medium transition-all ${
                    selectedPlayer === player.id
                      ? "bg-primary text-primary-foreground shadow-lg scale-105"
                      : isDisabled
                        ? "opacity-50 cursor-not-allowed"
                        : "hover:border-primary hover:bg-primary/5"
                  }`}
                  onClick={() => handleSelectPlayer(player.id)}
                  disabled={isDisabled}
                >
                  {player.name}
                </Button>
              )
            })}
          </div>
        </div>
      </main>

      {/* Footer with Progress Bar */}
      <footer className="border-t bg-card">
        <div className="container mx-auto px-4 py-3 max-w-4xl">
          <Progress value={progressPercentage} className="h-2" />
        </div>
        <div className="container mx-auto px-4 py-3 max-w-4xl">
          <p className="text-center text-xs text-muted-foreground">
            Hecho con <span className="text-red-500">❤️</span> para el equipo Autonomy
          </p>
        </div>
      </footer>
    </div>
  )
}