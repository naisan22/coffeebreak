"use client"

import { useState, useEffect, useCallback, use, useRef } from "react"
import { useRouter } from "next/navigation"
import { Coffee, LogOut, X, Trophy, Star } from "lucide-react"
import { Button } from "@/components/ui/button"
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card"
import { supabase } from "@/lib/supabase-client"
import { nextRound, startRoundTimer } from "@/app/actions"
import { gsap } from "gsap"

interface Participant {
  id: string
  name: string
}

interface Answer {
  id: string
  user_id: string
  selected_user_id: string
  is_correct: boolean
  users: Participant
  selected_user: Participant
}

interface Round {
  id: string
  fact_id: string
  order_index: number
  fact: {
    id: string
    text: string
    participant_id: string
    user: Participant
  }
}

interface Room {
  id: string
  code: string
  current_round_index: number
  total_rounds: number
  status: string
}

interface Score {
  user_id: string
  name: string
  total_score: number
}

interface UserAnswer {
  responder_id: string
  guessed_id: string
  is_correct: boolean
}

interface GamePlayer {
  id: string
  name: string
}

export default function RevealPage({ params }: { params: Promise<{ code: string }> }) {
  const router = useRouter()
  const resolvedParams = use(params)
  const roomCode = resolvedParams.code
  const [currentRound, setCurrentRound] = useState<Round | null>(null)
  const [answers, setAnswers] = useState<Answer[]>([])
  const [scores, setScores] = useState<Score[]>([])
  const [room, setRoom] = useState<Room | null>(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [participant, setParticipant] = useState<Participant | null>(null)
  const [isOwner, setIsOwner] = useState(false)
  const [totalRounds, setTotalRounds] = useState<number>(0)
  const [participants, setParticipants] = useState<GamePlayer[]>([])
  const [userAnswer, setUserAnswer] = useState<UserAnswer | null>(null)
  const [pointsEarned, setPointsEarned] = useState<number>(0)
  const [userPosition, setUserPosition] = useState<number>(0)
  
  // Refs for animations
  const pointsRef = useRef<HTMLDivElement>(null)
  const positionRef = useRef<HTMLDivElement>(null)
  const playersGridRef = useRef<HTMLDivElement>(null)

  // Load participant data
  useEffect(() => {
    const stored = localStorage.getItem('coffeegame_participant')
    if (stored) {
      const data = JSON.parse(stored)
      setParticipant(data)
    }
  }, [])

  // Load reveal data
  const loadRevealData = useCallback(async () => {
    try {
      console.log('🔍 Loading reveal data for room:', roomCode)
      
      // Get room data
      const { data: roomData, error: roomError } = await supabase
        .from('rooms')
        .select('*')
        .eq('code', roomCode)
        .single()

      if (roomError || !roomData) {
        throw new Error('Room not found')
      }

      setRoom(roomData)
      setIsOwner(participant?.id === roomData.owner_id)

      // Load total rounds count
      const { data: allRounds, error: allRoundsError } = await supabase
        .from('rounds')
        .select('order_index')
        .eq('room_id', roomData.id)
        .order('order_index')
      
      if (!allRoundsError && allRounds) {
        setTotalRounds(allRounds.length)
      }

      // Get current round data
      const { data: roundData, error: roundError } = await supabase
        .from('rounds')
        .select(`
          *,
          facts (
            id,
            text,
            participant_id
          )
        `)
        .eq('room_id', roomData.id)
        .eq('order_index', roomData.current_round_index)
        .single()

      if (roundError || !roundData) {
        throw new Error('Round not found')
      }

      // Get the user info for the fact owner separately
      const { data: factOwner, error: factOwnerError } = await supabase
        .from('participants')
        .select('name')
        .eq('id', roundData.facts.participant_id)
        .single()

      if (factOwnerError) {
        console.error('Error loading fact owner:', factOwnerError)
      }

      setCurrentRound({
        ...roundData,
        fact: {
          ...roundData.facts,
          user: {
            name: factOwner?.name || 'Usuario desconocido'
          }
        }
      })

      // Load all participants
      const { data: participantsData, error: participantsError } = await supabase
        .from('participants')
        .select('id, name')
        .eq('room_id', roomData.id)

      if (participantsError) {
        console.error('Error loading participants:', participantsError)
      } else {
        setParticipants(participantsData || [])
      }

      // Get current user's answer for this round
      let userAnswerData = null
      if (participant?.id) {
        const { data: answerData, error: userAnswerError } = await supabase
          .from('answers')
          .select('responder_id, guessed_id, is_correct')
          .eq('round_id', roundData.id)
          .eq('responder_id', participant.id)
          .single()

        if (!userAnswerError && answerData) {
          userAnswerData = answerData
          setUserAnswer(answerData)
        }
      }

      // Load current scores to determine position and points
      const { data: currentScoresData, error: currentScoresError } = await supabase
        .from('participants')
        .select(`
          id,
          name,
          score
        `)
        .eq('room_id', roomData.id)
        .order('score', { ascending: false })

      if (!currentScoresError && currentScoresData) {
        const mappedScores = currentScoresData.map(participant => ({
          user_id: participant.id,
          name: participant.name,
          total_score: participant.score || 0
        }))
        setScores(mappedScores)
        
        // Find user's position and calculate points earned this round
        if (participant?.id) {
          const userIndex = currentScoresData.findIndex(s => s.id === participant.id)
          setUserPosition(userIndex + 1)
          
          // Calculate points earned this round based on actual position
          if (userAnswerData?.is_correct) {
            // Get all correct answers for this round to determine position
            const { data: correctAnswers, error: correctAnswersError } = await supabase
              .from('answers')
              .select('responder_id, created_at')
              .eq('round_id', roundData.id)
              .eq('is_correct', true)
              .order('created_at', { ascending: true })

            if (!correctAnswersError && correctAnswers) {
              // Find user's position among correct answers
              const userPosition = correctAnswers.findIndex(answer => answer.responder_id === participant.id) + 1
              
              // Calculate points based on position (same logic as in actions.ts)
              let pointsForThisRound = 0
              switch (userPosition) {
                case 1:
                  pointsForThisRound = 10 // First correct answer
                  break
                case 2:
                  pointsForThisRound = 8  // Second correct answer
                  break
                case 3:
                  pointsForThisRound = 5  // Third correct answer
                  break
                default:
                  pointsForThisRound = 4  // Fourth and beyond correct answers
                  break
              }
              
              setPointsEarned(pointsForThisRound)
            } else {
              // Fallback to showing some points if we can't determine position
              setPointsEarned(4)
            }
          } else {
            setPointsEarned(0)
          }
        }
      }

      setLoading(false)
    } catch (error) {
      console.error('Error loading reveal data:', error)
      setError(error instanceof Error ? error.message : 'Error desconocido')
      setLoading(false)
    }
  }, [roomCode, participant?.id])

  useEffect(() => {
    if (participant) {
      loadRevealData()
    }
  }, [participant, loadRevealData])

  // Animations with GSAP
  useEffect(() => {
    if (loading || !participants.length) return

    const tl = gsap.timeline()

    // Initial state - hide elements
    gsap.set([pointsRef.current, positionRef.current], {
      opacity: 0,
      scale: 0.5,
      y: 20,
    })

    if (playersGridRef.current) {
      const playerCards = playersGridRef.current.querySelectorAll('.player-card')
      gsap.set(playerCards, {
        opacity: 0,
        scale: 0.8,
        y: 30,
      })

      // Animate player cards first
      tl.to(playerCards, {
        opacity: 1,
        scale: 1,
        y: 0,
        duration: 0.5,
        stagger: 0.1,
        ease: "back.out(1.7)",
      })
    }

    // Then animate stats
    if (pointsRef.current) {
      tl.to(pointsRef.current, {
        opacity: 1,
        scale: 1,
        y: 0,
        duration: 0.6,
        ease: "back.out(1.7)",
      }, "-=0.3")
      .to(pointsRef.current, {
        scale: 1.1,
        duration: 0.2,
        yoyo: true,
        repeat: 1,
      })
    }

    if (positionRef.current) {
      tl.to(positionRef.current, {
        opacity: 1,
        scale: 1,
        y: 0,
        duration: 0.6,
        ease: "back.out(1.7)",
      }, "-=0.4")
      .to(positionRef.current, {
        scale: 1.1,
        duration: 0.2,
        yoyo: true,
        repeat: 1,
      })
    }

    return () => {
      tl.kill()
    }
  }, [loading, participants, pointsEarned, userPosition])

  // Subscribe to room updates via broadcast (early subscription)
  useEffect(() => {
    if (!roomCode) return

    console.log('📡 Subscribing to room updates for room code:', roomCode)
    
    const channel = supabase
      .channel(`room-${roomCode}-navigation`)
      .on('broadcast', { event: 'room_update' }, async (payload) => {
        console.log('📡 Room update received:', payload)
        
        if (payload.payload?.type === 'next_round') {
          console.log('🚀 Navigating to next round via broadcast')
          router.push(`/room/${roomCode}/play`)
        } else if (payload.payload?.type === 'game_finished') {
          console.log('🏆 Navigating to results via broadcast')
          router.push(`/room/${roomCode}/results`)
        }
      })
      .subscribe((status) => {
        console.log('📡 Broadcast subscription status:', status)
      })

    return () => {
      console.log('📡 Unsubscribing from room updates')
      supabase.removeChannel(channel)
    }
  }, [roomCode, router])

  const handleNextRound = useCallback(async () => {
    if (!room || !isOwner) return

    try {
      console.log('⏭️ Advancing to next round')
      
      const result = await nextRound({ roomId: room.id })
      
      // Send broadcast to all participants using room code
      const channel = supabase.channel(`room-${roomCode}-navigation`)
      await channel.subscribe()
      
      if (result.gameFinished) {
        // Broadcast game finished
        console.log('📡 Broadcasting game_finished to all participants')
        await channel.send({
          type: 'broadcast',
          event: 'room_update',
          payload: { type: 'game_finished' }
        })
        
        // Navigate owner to final results
        router.push(`/room/${roomCode}/results`)
      } else {
        // Broadcast next round
        console.log('📡 Broadcasting next_round to all participants')
        await channel.send({
          type: 'broadcast',
          event: 'room_update',
          payload: { type: 'next_round' }
        })
        
        // Start the timer AFTER broadcast is sent
        await startRoundTimer({ roomId: room.id })
        
        // Navigate owner to next round
        router.push(`/room/${roomCode}/play`)
      }
      
      // Clean up channel
      supabase.removeChannel(channel)
    } catch (error) {
      console.error('Error advancing round:', error)
      setError(error instanceof Error ? error.message : 'Error avanzando ronda')
    }
  }, [room, isOwner, roomCode, router])

  // No automatic timer - only manual navigation by owner
  // The owner can manually advance when ready



  const handleExit = () => {
    localStorage.removeItem('coffeegame_participant')
    router.push("/")
  }

  if (loading) {
    return (
      <div className="min-h-screen bg-background flex items-center justify-center">
        <div className="text-center">
          <Coffee className="h-8 w-8 text-primary mx-auto mb-4 animate-pulse" />
          <p className="text-muted-foreground">Cargando resultados...</p>
        </div>
      </div>
    )
  }

  if (error) {
    return (
      <div className="min-h-screen bg-background flex items-center justify-center">
        <Card className="w-full max-w-md">
          <CardContent className="p-6 text-center">
            <X className="h-8 w-8 text-destructive mx-auto mb-4" />
            <p className="text-destructive mb-4">{error}</p>
            <Button onClick={() => router.push("/")} variant="outline">
              Volver al inicio
            </Button>
          </CardContent>
        </Card>
      </div>
    )
  }

  if (!currentRound || !room) {
    return null
  }



  return (
    <div className="min-h-screen bg-background flex flex-col">
      {/* Header */}
      <header className="border-b bg-card">
        <div className="container mx-auto px-4 py-4 flex items-center justify-between max-w-4xl">
          <div className="flex items-center gap-3">
            <Coffee className="h-6 w-6 text-primary" />
            <div>
              <h1 className="text-lg font-semibold text-foreground">Sala {roomCode.toUpperCase()}</h1>
              <p className="text-sm text-muted-foreground">
                Resultado de la ronda {room ? (room.current_round_index + 1) : ''}
                {totalRounds > 0 ? `/${totalRounds}` : ''}
              </p>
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
          {/* Stats Row */}
          <div className="flex items-center justify-between">
            <div ref={pointsRef} className="text-center">
              <p className="text-sm text-muted-foreground mb-1">Puntos ganados</p>
              <div className="flex items-center gap-2">
                <Star className={`h-5 w-5 ${pointsEarned > 0 ? 'text-yellow-500' : 'text-gray-400'}`} />
                <span className={`text-2xl font-bold ${pointsEarned > 0 ? 'text-green-600' : 'text-gray-500'}`}>
                  +{pointsEarned}
                </span>
              </div>
            </div>
            <div ref={positionRef} className="text-center">
              <p className="text-sm text-muted-foreground mb-1">Tu posición</p>
              <div className="flex items-center gap-2">
                <Trophy className={`h-5 w-5 ${userPosition <= 3 ? 'text-yellow-500' : 'text-gray-400'}`} />
                <span className={`text-2xl font-bold ${userPosition <= 3 ? 'text-primary' : 'text-gray-500'}`}>
                  #{userPosition}
                </span>
              </div>
            </div>
          </div>

          {/* Fun Fact Card */}
          <Card className="border-2 border-primary/20 bg-gradient-to-br from-card to-primary/5">
            <CardContent className="p-8 text-center">
              <p className="text-2xl md:text-3xl font-semibold text-foreground leading-relaxed">
                &ldquo;{currentRound.fact.text}&rdquo;
              </p>
            </CardContent>
          </Card>

          {/* Instructions / Feedback */}
          <div className="text-center">
            {userAnswer?.is_correct ? (
              <p className="text-lg text-green-600 font-medium">
                ¡Correcto! Has ganado {pointsEarned} puntos ✅
              </p>
            ) : (
              <p className="text-lg text-red-600 font-medium">
                Incorrecto. Has ganado 0 puntos ❌
              </p>
            )}
          </div>

          {/* Player Options Grid - Results View */}
          <div ref={playersGridRef} className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-4 gap-3">
            {participants.map((player) => {
              const isUserSelection = userAnswer?.guessed_id === player.id
              const isCorrectAnswer = player.id === currentRound.fact.participant_id
              
              // Determine card style based on state
              const cardVariant: "outline" | "default" = "outline"
              let cardStyle = ""
              
              if (isUserSelection && isCorrectAnswer) {
                // User selected correctly - green
                cardStyle = "border-green-500 bg-green-100 dark:bg-green-900 text-green-800 dark:text-green-100"
              } else if (isUserSelection && !isCorrectAnswer) {
                // User selected incorrectly - red
                cardStyle = "border-red-500 bg-red-100 dark:bg-red-900 text-red-800 dark:text-red-100"
              } else if (isCorrectAnswer && !isUserSelection) {
                // Correct answer but user didn't select - orange
                cardStyle = "border-orange-500 bg-orange-100 dark:bg-orange-900 text-orange-800 dark:text-orange-100"
              } else {
                // Default style
                cardStyle = "border-muted"
              }

              return (
                <Button
                  key={player.id}
                  variant={cardVariant}
                  className={`player-card h-auto py-4 px-4 text-base font-medium transition-all cursor-default ${cardStyle}`}
                  disabled
                >
                  {player.name}
                </Button>
              )
            })}
          </div>

          {/* Continue Button - Only for Owner */}
          {isOwner && (
            <div className="flex justify-center pt-4">
              <Button 
                onClick={handleNextRound}
                size="lg"
                className="w-full sm:w-auto bg-primary hover:bg-primary/90 text-primary-foreground"
              >
                {room && totalRounds > 0 && (room.current_round_index + 1) === totalRounds 
                  ? "Ver resultados finales" 
                  : "Continuar al siguiente dato"
                }
              </Button>
            </div>
          )}

          {/* Waiting Message for Non-Owners */}
          {!isOwner && (
            <div className="text-center pt-4">
              <p className="text-muted-foreground">
                Esperando a que el organizador continúe...
              </p>
            </div>
          )}
        </div>
      </main>
    </div>
  )
}