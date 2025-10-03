"use client"

import { useState, useEffect, useCallback, use } from "react"
import { useRouter } from "next/navigation"
import { Coffee, LogOut, Check, Clock, X } from "lucide-react"
import { Button } from "@/components/ui/button"
import { Card, CardContent } from "@/components/ui/card"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { supabase } from "@/lib/supabase-client"

interface Player {
  id: string
  name: string
  isReady: boolean
}

interface Room {
  id: string
  code: string
  owner_id: string | null
  facts_per_person: number
  seconds_per_round: number
  status: string
  created_at: string
}

export default function RoomPage({ params }: { params: Promise<{ code: string }> }) {
  const router = useRouter()
  const resolvedParams = use(params)
  const roomCode = resolvedParams.code

  // State management
  const [room, setRoom] = useState<Room | null>(null)
  const [players, setPlayers] = useState<Player[]>([])
  const [isOwner, setIsOwner] = useState(false)
  const [currentUserId, setCurrentUserId] = useState<string | null>(null)
  const [factsPerPerson, setFactsPerPerson] = useState(3)
  const [secondsPerRound, setSecondsPerRound] = useState(20)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)

  // Load room data and check ownership
  useEffect(() => {
    const loadRoomData = async () => {
      try {
        // Get current user from localStorage (set during room join/create)
        const storedUserData = localStorage.getItem('coffeegame_participant')
        
        if (!storedUserData) {
          setError("No se encontró información del usuario. Redirigiendo...")
          setTimeout(() => router.push("/"), 2000)
          return
        }

        const userData = JSON.parse(storedUserData)
        setCurrentUserId(userData.id)

        // Fetch room data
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

        setRoom(roomData)
        setIsOwner(roomData.owner_id === userData.id)
        setFactsPerPerson(roomData.facts_per_user)
        setSecondsPerRound(roomData.answer_seconds)

        // Fetch participants
        const { data: participantsData, error: participantsError } = await supabase
          .from('participants')
          .select('*')
          .eq('room_id', roomData.id)

        if (participantsError) {
          console.error("Error loading participants:", participantsError)
        } else {
          const playersData = participantsData.map(p => ({
            id: p.id,
            name: p.name,
            isReady: p.ready
          }))
          setPlayers(playersData)
        }

        setLoading(false)
      } catch (err) {
        console.error("Error loading room:", err)
        setError("Error al cargar la sala")
        setLoading(false)
      }
    }

    loadRoomData()
  }, [roomCode, router])

  const loadParticipants = useCallback(async () => {
    if (!room) return

    console.log('👥 Loading participants for room:', room.id)
    
    const { data: participantsData, error } = await supabase
      .from('participants')
      .select('*')
      .eq('room_id', room.id)
      .order('created_at', { ascending: true })

    if (error) {
      console.error('❌ Error loading participants:', error)
    } else if (participantsData) {
      console.log('✅ Loaded participants:', participantsData)
      const playersData = participantsData.map(p => ({
        id: p.id,
        name: p.name,
        isReady: p.ready || false
      }))
      setPlayers(playersData)
    }
  }, [room])

  // Real-time updates using Broadcast with fallback
  useEffect(() => {
    if (!room) return

    console.log('🔔 Setting up broadcast subscription for room:', room.id)
    
    let retryCount = 0
    const maxRetries = 3
    
    const setupSubscription = () => {
      const channel = supabase
        .channel(`room-${room.id}`, {
          config: {
            broadcast: { self: false },
            presence: { key: 'user-presence' }
          }
        })
        .on(
          'broadcast',
          { event: 'participant_joined' },
          (payload) => {
            console.log('👥 NEW participant joined via broadcast:', payload.payload)
            loadParticipants()
          }
        )
        .on(
          'broadcast',
          { event: 'participant_left' },
          (payload) => {
            console.log('👥 Participant left via broadcast:', payload.payload)
            loadParticipants()
          }
        )
        .on(
          'broadcast',
          { event: 'participant_updated' },
          (payload) => {
            console.log('👥 Participant updated via broadcast:', payload.payload)
            loadParticipants()
          }
        )
        .on(
          'broadcast',
          { event: 'room_updated' },
          (payload) => {
            console.log('🏠 Room updated via broadcast:', payload.payload)
            const roomUpdate = payload.payload
            
            if (roomUpdate.status === 'collecting') {
              console.log('🎯 Navigating to collect page due to room status change')
              // Add a small delay to ensure UI is ready
              setTimeout(() => {
                router.push(`/room/${roomCode}/collect`)
              }, 200)
            }
            
            // Also reload participants in case config changed
            if (roomUpdate.facts_per_user || roomUpdate.answer_seconds) {
              console.log('⚙️ Room configuration updated, reloading...')
              // Update local room state if needed
              setRoom(prev => prev ? {
                ...prev,
                facts_per_person: roomUpdate.facts_per_user || prev.facts_per_person,
                seconds_per_round: roomUpdate.answer_seconds || prev.seconds_per_round
              } : null)
            }
          }
        )
        .subscribe((status, err) => {
          console.log('📡 Broadcast subscription status:', status)
          
          if (err) {
            console.error('❌ Subscription error:', err)
            if (retryCount < maxRetries) {
              retryCount++
              console.log(`🔄 Retrying subscription (${retryCount}/${maxRetries})...`)
              setTimeout(setupSubscription, 1000 * retryCount)
            }
          } else if (status === 'SUBSCRIBED') {
            console.log('✅ Successfully subscribed to broadcast updates')
            retryCount = 0 // Reset retry count on success
            // Load participants only once when subscription is established
            loadParticipants()
          } else if (status === 'CHANNEL_ERROR') {
            console.error('❌ Channel error occurred')
            if (retryCount < maxRetries) {
              retryCount++
              console.log(`🔄 Retrying after channel error (${retryCount}/${maxRetries})...`)
              setTimeout(setupSubscription, 2000 * retryCount)
            }
          } else if (status === 'CLOSED') {
            console.log('📡 Subscription closed')
          }
        })

      return channel
    }

    const channel = setupSubscription()

    return () => {
      console.log('🔇 Removing broadcast subscription for room:', room.id)
      if (channel) {
        supabase.removeChannel(channel)
      }
    }
  }, [room, loadParticipants, router, roomCode])

  // Fallback: Check room status every 10 seconds to catch missed broadcasts
  useEffect(() => {
    if (!room) return

    const statusCheckInterval = setInterval(async () => {
      try {
        console.log('🔍 Fallback: Checking room status...')
        const { data: currentRoom, error } = await supabase
          .from('rooms')
          .select('status')
          .eq('id', room.id)
          .single()

        if (!error && currentRoom && currentRoom.status !== room.status) {
          console.log(`🚨 Status mismatch detected! Local: ${room.status}, Remote: ${currentRoom.status}`)
          
          if (currentRoom.status === 'collecting') {
            console.log('🎯 Fallback navigation to collect page')
            router.push(`/room/${roomCode}/collect`)
          }
        }
      } catch (error) {
        console.error('❌ Fallback status check error:', error)
      }
    }, 10000) // Check every 10 seconds

    return () => clearInterval(statusCheckInterval)
  }, [room, router, roomCode])


  const handleRemovePlayer = async (playerId: string) => {
    if (!isOwner || !room) return

    try {
      const { error } = await supabase
        .from('participants')
        .delete()
        .eq('id', playerId)
        .eq('room_id', room.id)

      if (error) {
        console.error("Error removing player:", error)
        setError("Error al eliminar jugador")
      } else {
        // Remove from local state immediately for better UX
        setPlayers(players.filter(p => p.id !== playerId))
        
        // Send broadcast notification
        try {
          await supabase
            .channel(`room-${room.id}`)
            .send({
              type: 'broadcast',
              event: 'participant_left',
              payload: {
                participant_id: playerId,
                room_id: room.id,
                timestamp: new Date().toISOString()
              }
            })
          console.log('📡 Broadcast sent: participant_left')
        } catch (broadcastError) {
          console.error('❌ Broadcast error:', broadcastError)
        }
      }
    } catch (err) {
      console.error("Error removing player:", err)
      setError("Error al eliminar jugador")
    }
  }

  const handleUpdateConfig = useCallback(async () => {
    if (!isOwner || !room) return

    try {
      const { error } = await supabase
        .from('rooms')
        .update({
          facts_per_user: factsPerPerson,
          answer_seconds: secondsPerRound
        })
        .eq('id', room.id)

      if (error) {
        console.error("Error updating config:", error)
        setError("Error al actualizar configuración")
      } else {
        // Send broadcast notification
        try {
          await supabase
            .channel(`room-${room.id}`)
            .send({
              type: 'broadcast',
              event: 'room_updated',
              payload: {
                room_id: room.id,
                facts_per_user: factsPerPerson,
                answer_seconds: secondsPerRound,
                timestamp: new Date().toISOString()
              }
            })
          console.log('📡 Broadcast sent: room_updated')
        } catch (broadcastError) {
          console.error('❌ Broadcast error:', broadcastError)
        }
      }
    } catch (err) {
      console.error("Error updating config:", err)
      setError("Error al actualizar configuración")
    }
  }, [isOwner, room, factsPerPerson, secondsPerRound])

  const handleStartGame = async () => {
    if (!isOwner || !room) return

    console.log('🎯 Starting game for room:', room.id)

    try {
      // Update room status to start fact collection
      console.log('📝 Updating room status to collecting...')
      const { error } = await supabase
        .from('rooms')
        .update({
          status: 'collecting',
          facts_per_user: factsPerPerson,
          answer_seconds: secondsPerRound
        })
        .eq('id', room.id)

      if (error) {
        console.error("❌ Error starting game:", error)
        setError("Error al iniciar el juego")
      } else {
        console.log("✅ Room status updated to collecting with config:", { factsPerPerson, secondsPerRound })
        
        // Send broadcast notification to all participants
        try {
          const channel = supabase.channel(`room-${room.id}`)
          const broadcastResult = await channel.send({
            type: 'broadcast',
            event: 'room_updated',
            payload: {
              room_id: room.id,
              status: 'collecting',
              facts_per_user: factsPerPerson,
              answer_seconds: secondsPerRound,
              timestamp: new Date().toISOString()
            }
          })
          console.log('📡 Broadcast sent: room_updated (collecting)', broadcastResult)
          
          // Give a small delay to ensure broadcast is sent before navigating
          await new Promise(resolve => setTimeout(resolve, 100))
        } catch (broadcastError) {
          console.error('❌ Broadcast error:', broadcastError)
        }
        
        // Navigate to fact collection screen
        console.log('🚀 Navigating to collect page...')
        router.push(`/room/${roomCode}/collect`)
      }
    } catch (err) {
      console.error("💥 Error starting game:", err)
      setError("Error al iniciar el juego")
    }
  }

  const handleExit = () => {
    // Clear user data and return home
    localStorage.removeItem('coffeegame_participant')
    router.push("/")
  }

  // Update config when values change (debounced)
  useEffect(() => {
    if (!isOwner || !room) return
    
    const timeoutId = setTimeout(() => {
      handleUpdateConfig()
    }, 1000)

    return () => clearTimeout(timeoutId)
  }, [factsPerPerson, secondsPerRound, isOwner, room, handleUpdateConfig])

  if (loading) {
    return (
      <div className="min-h-screen bg-neutral-50 flex items-center justify-center">
        <div className="text-center">
          <Coffee className="h-8 w-8 text-primary mx-auto mb-4 animate-pulse" />
          <p className="text-muted-foreground">Cargando sala...</p>
        </div>
      </div>
    )
  }

  if (error) {
    return (
      <div className="min-h-screen bg-neutral-50 flex items-center justify-center">
        <div className="text-center">
          <X className="h-8 w-8 text-destructive mx-auto mb-4" />
          <p className="text-destructive mb-4">{error}</p>
          <Button onClick={() => router.push("/")} variant="outline">
            Volver al inicio
          </Button>
        </div>
      </div>
    )
  }

  return (
    <div className="min-h-screen bg-neutral-50 flex flex-col">
      {/* Header */}
      <header className="bg-background border-b border-border px-4 py-4">
        <div className="max-w-2xl mx-auto flex items-center justify-between">
          <div className="flex items-center gap-3">
            <Coffee className="h-6 w-6 text-primary" />
            <div>
              <h1 className="text-xl font-bold text-foreground">Sala {roomCode}</h1>
              <p className="text-sm text-muted-foreground">Lobby</p>
            </div>
          </div>
          <Button
            variant="ghost"
            size="sm"
            onClick={handleExit}
            className="text-muted-foreground hover:text-foreground"
          >
            <LogOut className="h-4 w-4 mr-2" />
            Salir
          </Button>
        </div>
      </header>

      {/* Main Content */}
      <main className="flex-1 px-4 py-8">
        <div className="max-w-2xl mx-auto space-y-6">
          {/* Players List */}
          <Card>
            <CardContent className="p-6">
              <h2 className="text-lg font-semibold text-foreground mb-4">
                Participantes ({players.length})
              </h2>
              {players.length === 0 ? (
                <p className="text-muted-foreground text-center py-8">
                  No hay participantes en la sala
                </p>
              ) : (
                <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                  {players.map((player) => (
                    <div
                      key={player.id}
                      className="flex items-center justify-between p-3 rounded-lg bg-muted/50 border border-border"
                    >
                      <div className="flex items-center gap-2 flex-1 min-w-0">
                        {player.isReady ? (
                          <Check className="h-5 w-5 text-green-600 flex-shrink-0" />
                        ) : (
                          <Clock className="h-5 w-5 text-amber-500 flex-shrink-0" />
                        )}
                        <span className="text-sm font-medium text-foreground truncate">
                          {player.name}
                          {player.id === currentUserId && " (tú)"}
                        </span>
                      </div>
                      {isOwner && player.id !== currentUserId && (
                        <Button
                          variant="ghost"
                          size="sm"
                          onClick={() => handleRemovePlayer(player.id)}
                          className="h-8 w-8 p-0 text-muted-foreground hover:text-destructive flex-shrink-0"
                        >
                          <X className="h-4 w-4" />
                        </Button>
                      )}
                    </div>
                  ))}
                </div>
              )}
            </CardContent>
          </Card>

          {/* Owner Controls */}
          {isOwner && (
            <Card>
              <CardContent className="p-6 space-y-4">
                <h2 className="text-lg font-semibold text-foreground">Configuración</h2>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div className="space-y-2">
                    <Label htmlFor="facts" className="text-sm font-medium text-foreground">
                      Datos por persona
                    </Label>
                    <Input
                      id="facts"
                      type="number"
                      min="1"
                      max="10"
                      value={factsPerPerson}
                      onChange={(e) => setFactsPerPerson(Number(e.target.value))}
                      className="bg-background"
                    />
                  </div>

                  <div className="space-y-2">
                    <Label htmlFor="seconds" className="text-sm font-medium text-foreground">
                      Segundos por ronda
                    </Label>
                    <Input
                      id="seconds"
                      type="number"
                      min="10"
                      max="60"
                      value={secondsPerRound}
                      onChange={(e) => setSecondsPerRound(Number(e.target.value))}
                      className="bg-background"
                    />
                  </div>
                </div>

                <Button
                  onClick={handleStartGame}
                  disabled={players.length === 0}
                  className="w-full bg-primary hover:bg-primary/90 text-primary-foreground font-semibold py-6 text-base disabled:opacity-50"
                >
                  Comenzar recogida de datos
                </Button>
              </CardContent>
            </Card>
          )}

          {/* Instructions */}
          <p className="text-sm text-muted-foreground text-center px-4">
            Cada persona deberá añadir sus datos antes de empezar el juego
          </p>
        </div>
      </main>

      {/* Footer */}
      <footer className="py-6 px-4 border-t border-border bg-background">
        <div className="max-w-2xl mx-auto text-center">
          <p className="text-sm text-muted-foreground">
            Hecho con <span className="text-red-500">❤️</span> para el equipo Autonomy
          </p>
        </div>
      </footer>
    </div>
  )
}