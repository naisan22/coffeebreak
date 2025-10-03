"use client"

import type React from "react"

import { useState } from "react"
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card"
import { Input } from "@/components/ui/input"
import { Button } from "@/components/ui/button"
import { Label } from "@/components/ui/label"
import { joinRoom } from "@/app/actions"

interface JoinRoomCardProps {
  onToggle: () => void
}

export function JoinRoomCard({ onToggle }: JoinRoomCardProps) {
  const [name, setName] = useState("")
  const [roomCode, setRoomCode] = useState("")
  const [loading, setLoading] = useState(false)

  const handleJoinRoom = async (e: React.FormEvent) => {
    e.preventDefault()

    if (!name.trim() || !roomCode.trim()) return

    setLoading(true)
    try {
      const { room, participant } = await joinRoom({ 
        code: roomCode.trim().toUpperCase(), 
        name: name.trim() 
      })
      
      // Guardar datos del participante en localStorage
      localStorage.setItem('coffeegame_participant', JSON.stringify({
        id: participant.id,
        name: participant.name,
        room_id: room.id,
        is_owner: participant.is_owner
      }))
      
      // Redirigir a la sala
      window.location.href = `/room/${room.code}`
    } catch (error) {
      alert(error instanceof Error ? error.message : 'Error uniéndose a la sala')
      setLoading(false)
    }
  }

  return (
    <Card className="border-2 shadow-lg hover:shadow-xl transition-shadow">
      <CardHeader>
        <CardTitle className="text-2xl">Unirse a sala</CardTitle>
      </CardHeader>
      <CardContent>
        <form onSubmit={handleJoinRoom} className="space-y-4">
          <div className="space-y-2">
            <Label htmlFor="join-name">Tu nombre</Label>
            <Input
              id="join-name"
              type="text"
              placeholder="Ej: Carlos"
              value={name}
              onChange={(e) => setName(e.target.value)}
              required
              disabled={loading}
              className="text-base"
            />
          </div>
          <div className="space-y-2">
            <Label htmlFor="room-code">Código de sala</Label>
            <Input
              id="room-code"
              type="text"
              placeholder="Ej: ABC123"
              value={roomCode}
              onChange={(e) => setRoomCode(e.target.value.toUpperCase())}
              maxLength={6}
              required
              disabled={loading}
              className="text-base uppercase"
            />
          </div>
          <Button
            type="submit"
            size="lg"
            disabled={loading}
            className="w-full text-base font-semibold bg-primary hover:bg-primary/90 text-primary-foreground"
          >
            {loading ? 'Uniéndose...' : 'Entrar'}
          </Button>
          <div className="text-center pt-2">
            <button
              type="button"
              onClick={onToggle}
              disabled={loading}
              className="text-sm text-muted-foreground hover:text-foreground hover:underline transition-colors disabled:opacity-50"
            >
              ¿Quieres crear una sala?
            </button>
          </div>
        </form>
      </CardContent>
    </Card>
  )
}