"use client"

import { useEffect, useRef, useState, use } from "react"
import { useRouter } from "next/navigation"
import { Coffee, Trophy, Medal, Crown } from "lucide-react"
import { Button } from "@/components/ui/button"
import { Card } from "@/components/ui/card"
import { supabase } from "@/lib/supabase-client"
import gsap from "gsap"

interface PlayerResult {
  id: string
  name: string
  score: number
}

export default function ResultsPage({ params }: { params: Promise<{ code: string }> }) {
  const router = useRouter()
  const resolvedParams = use(params)
  const roomCode = resolvedParams.code.toUpperCase()

  // State management
  const [players, setPlayers] = useState<PlayerResult[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)

  // Refs for animations
  const thirdRef = useRef<HTMLDivElement>(null)
  const secondRef = useRef<HTMLDivElement>(null)
  const firstRef = useRef<HTMLDivElement>(null)
  const confettiRef = useRef<HTMLDivElement>(null)

  // Load results data
  useEffect(() => {
    const loadResults = async () => {
      try {
        // Get current user from localStorage
        const storedUserData = localStorage.getItem('coffeegame_participant')
        if (!storedUserData) {
          setError("No se encontró información del usuario")
          setTimeout(() => router.push("/"), 2000)
          return
        }

        // Fetch room data to verify it's finished
        const { data: roomData, error: roomError } = await supabase
          .from('rooms')
          .select('*')
          .eq('code', roomCode)
          .single()

        console.log('🔍 Results page - Room data:', roomData)
        console.log('🔍 Results page - Room error:', roomError)

        if (roomError || !roomData) {
          setError("Sala no encontrada")
          setTimeout(() => router.push("/"), 2000)
          return
        }

        // Check rounds to determine if game should be finished
        const { count: totalRounds } = await supabase
          .from('rounds')
          .select('id', { count: 'exact' })
          .eq('room_id', roomData.id)

        console.log('🔍 Results page - Total rounds:', totalRounds)
        console.log('🔍 Results page - Current round index:', roomData.current_round_index)
        console.log('🔍 Results page - Room status:', roomData.status)

        // If all rounds are completed but status is not finished, update it
        if (totalRounds && roomData.current_round_index >= totalRounds - 1 && roomData.status !== 'finished') {
          console.log('🔄 Game should be finished, updating room status...')
          const { error: updateError } = await supabase
            .from('rooms')
            .update({ status: 'finished' })
            .eq('id', roomData.id)

          if (updateError) {
            console.error('❌ Error updating room status to finished:', updateError)
          } else {
            console.log('✅ Room status updated to finished')
            roomData.status = 'finished' // Update local data
          }
        }

        if (roomData.status !== 'finished') {
          console.log('🔄 Game not finished yet, redirecting...')
          // Game not finished yet, redirect back to game
          if (roomData.status === 'playing') {
            router.push(`/room/${roomCode}/play`)
          } else if (roomData.status === 'collecting') {
            router.push(`/room/${roomCode}/collect`)
          } else {
            router.push(`/room/${roomCode}`)
          }
          return
        }

        // Fetch participants with scores
        const { data: participantsData, error: participantsError } = await supabase
          .from('participants')
          .select('id, name, score')
          .eq('room_id', roomData.id)
          .order('score', { ascending: false }) // Order by score descending

        console.log('🏆 Participants data loaded:', participantsData)

        if (participantsError) {
          console.error("Error loading participants:", participantsError)
          setError("Error cargando resultados")
        } else {
          setPlayers(participantsData || [])
        }

        setLoading(false)
      } catch (err) {
        console.error("Error loading results:", err)
        setError("Error al cargar los resultados")
        setLoading(false)
      }
    }

    loadResults()
  }, [roomCode, router])

  // Podium animation
  useEffect(() => {
    if (loading || players.length === 0) return

    const tl = gsap.timeline()

    // Initial state - hide all podium positions (only set refs that exist)
    const validRefs = [thirdRef.current, secondRef.current, firstRef.current].filter(Boolean)
    if (validRefs.length > 0) {
      gsap.set(validRefs, {
        opacity: 0,
        scale: 0.5,
        y: 50,
      })
    }

    // Animate 3rd place (if exists)
    if (players.length >= 3 && thirdRef.current) {
      tl.to(thirdRef.current, {
        opacity: 1,
        scale: 1,
        y: 0,
        duration: 0.6,
        ease: "back.out(1.7)",
      }).to(thirdRef.current, {
        scale: 1.1,
        duration: 0.2,
        yoyo: true,
        repeat: 1,
      })
    }

    // Animate 2nd place (if exists)
    if (players.length >= 2 && secondRef.current) {
      tl.to(
        secondRef.current,
        {
          opacity: 1,
          scale: 1,
          y: 0,
          duration: 0.6,
          ease: "back.out(1.7)",
        },
        "+=0.3",
      ).to(secondRef.current, {
        scale: 1.1,
        duration: 0.2,
        yoyo: true,
        repeat: 1,
      })
    }

    // Animate 1st place with extra emphasis
    if (players.length >= 1 && firstRef.current) {
      tl.to(
        firstRef.current,
        {
          opacity: 1,
          scale: 1,
          y: 0,
          duration: 0.8,
          ease: "back.out(2)",
        },
        "+=0.3",
      )
        .to(firstRef.current, {
          scale: 1.15,
          duration: 0.3,
          yoyo: true,
          repeat: 1,
        })
        
      // Add confetti animation if ref exists
      if (confettiRef.current) {
        tl.to(
          confettiRef.current,
          {
            opacity: 1,
            duration: 0.5,
          },
          "-=0.5",
        )
      }
    }

    return () => {
      tl.kill()
    }
  }, [loading, players])

  const handleNewGame = () => {
    // Clear user data and return to home
    localStorage.removeItem('coffeegame_participant')
    router.push("/")
  }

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
        <div className="text-center">
          <p className="text-destructive mb-4">{error}</p>
          <Button onClick={() => router.push("/")} variant="outline">
            Volver al inicio
          </Button>
        </div>
      </div>
    )
  }

  const topThree = players.slice(0, 3)
  const restOfPlayers = players.slice(3)

  return (
    <div className="min-h-screen bg-background flex flex-col">
      {/* Header */}
      <header className="border-b bg-card">
        <div className="container mx-auto px-4 py-4 max-w-4xl">
          <div className="flex items-center justify-center gap-3">
            <Coffee className="h-6 w-6 text-primary" />
            <div className="text-center">
              <h1 className="text-2xl font-bold text-foreground">Team Autonomy</h1>
            </div>
          </div>
        </div>
      </header>

      {/* Main Content */}
      <main className="flex-1 container mx-auto px-4 py-8 max-w-4xl">
        {/* Title */}
        <div className="text-center mb-12">
          <h2 className="text-4xl font-bold text-foreground mb-2">🏆 Resultados finales</h2>
          <p className="text-muted-foreground">La partida ha terminado</p>
        </div>

        {/* Podium - Top 3 */}
        {topThree.length > 0 && (
          <div className="mb-12 relative">
            {/* Confetti effect */}
            <div
              ref={confettiRef}
              className="absolute inset-0 pointer-events-none opacity-0"
              style={{
                background: "radial-gradient(circle, rgba(251,191,36,0.1) 0%, transparent 70%)",
              }}
            />

            <div className="grid grid-cols-1 md:grid-cols-3 gap-6 md:gap-4 items-end">
              {/* 2nd Place - Left on desktop, second on mobile */}
              {topThree[1] && (
                <div ref={secondRef} className="order-2 md:order-1 flex flex-col items-center">
                  <Card className="w-full bg-gradient-to-br from-slate-100 to-slate-200 border-slate-300 p-6 text-center shadow-lg">
                    <div className="mb-3">
                      <Medal className="h-12 w-12 mx-auto text-slate-500" />
                    </div>
                    <div className="text-6xl font-bold text-slate-600 mb-2">2º</div>
                    <h3 className="text-xl font-semibold text-slate-800 mb-2">{topThree[1].name}</h3>
                    <p className="text-3xl font-bold text-slate-700">{topThree[1].score} pts</p>
                  </Card>
                </div>
              )}

              {/* 1st Place - Center, larger */}
              {topThree[0] && (
                <div ref={firstRef} className="order-1 md:order-2 flex flex-col items-center">
                  <Card className="w-full bg-gradient-to-br from-amber-200 to-yellow-300 border-amber-400 p-8 text-center shadow-2xl transform md:scale-110">
                    <div className="mb-4">
                      <Crown className="h-16 w-16 mx-auto text-amber-600" />
                    </div>
                    <div className="text-7xl font-bold text-amber-700 mb-3">1º</div>
                    <h3 className="text-2xl font-bold text-amber-900 mb-3">{topThree[0].name}</h3>
                    <p className="text-4xl font-bold text-amber-800">{topThree[0].score} pts</p>
                  </Card>
                </div>
              )}

              {/* 3rd Place - Right on desktop, third on mobile */}
              {topThree[2] && (
                <div ref={thirdRef} className="order-3 flex flex-col items-center">
                  <Card className="w-full bg-gradient-to-br from-orange-100 to-amber-200 border-orange-300 p-6 text-center shadow-lg">
                    <div className="mb-3">
                      <Trophy className="h-12 w-12 mx-auto text-orange-600" />
                    </div>
                    <div className="text-6xl font-bold text-orange-600 mb-2">3º</div>
                    <h3 className="text-xl font-semibold text-orange-800 mb-2">{topThree[2].name}</h3>
                    <p className="text-3xl font-bold text-orange-700">{topThree[2].score} pts</p>
                  </Card>
                </div>
              )}
            </div>
          </div>
        )}

        {/* Rest of players */}
        {restOfPlayers.length > 0 && (
          <div className="mb-8">
            <h3 className="text-xl font-semibold text-foreground mb-4 text-center">Clasificación completa</h3>
            <Card className="p-4">
              <div className="space-y-2">
                {restOfPlayers.map((player, index) => (
                  <div
                    key={player.id}
                    className="flex items-center justify-between p-3 rounded-lg bg-muted/50 hover:bg-muted transition-colors"
                  >
                    <div className="flex items-center gap-4">
                      <span className="text-2xl font-bold text-muted-foreground w-8">{index + 4}º</span>
                      <span className="font-medium text-foreground">{player.name}</span>
                    </div>
                    <span className="text-xl font-semibold text-foreground">{player.score} pts</span>
                  </div>
                ))}
              </div>
            </Card>
          </div>
        )}

        {/* No players message */}
        {players.length === 0 && (
          <div className="text-center mb-8">
            <p className="text-muted-foreground">No se encontraron resultados</p>
          </div>
        )}

        {/* Action buttons */}
        <div className="flex flex-col sm:flex-row gap-4 justify-center items-center">
          <Button
            onClick={handleNewGame}
            size="lg"
            className="w-full sm:w-auto bg-primary hover:bg-primary/90 text-primary-foreground"
          >
            Nueva partida
          </Button>
          <Button onClick={handleExit} variant="outline" size="lg" className="w-full sm:w-auto bg-transparent">
            Salir
          </Button>
        </div>
      </main>

      {/* Footer */}
      <footer className="border-t bg-card py-4">
        <div className="container mx-auto px-4 text-center">
          <p className="text-sm text-muted-foreground">Gracias por jugar ☕ Coffee Game</p>
        </div>
      </footer>
    </div>
  )
}