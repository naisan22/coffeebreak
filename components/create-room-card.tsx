"use client"

import type React from "react"

import { useState } from "react"
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card"
import { Input } from "@/components/ui/input"
import { Button } from "@/components/ui/button"
import { Label } from "@/components/ui/label"
import { createRoom } from "@/app/actions"

interface CreateRoomCardProps {
  onToggle: () => void
}

export function CreateRoomCard({ onToggle }: CreateRoomCardProps) {
  const [name, setName] = useState("")
  const [loading, setLoading] = useState(false)

  const handleCreateRoom = async (e: React.FormEvent) => {
    e.preventDefault()

    if (!name.trim()) return

    setLoading(true)
    try {
      const { room, participant } = await createRoom({ ownerName: name.trim() })
      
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
      alert(error instanceof Error ? error.message : 'Error creando sala')
      setLoading(false)
    }
  }

  return (
    <Card className="border-2 shadow-lg hover:shadow-xl transition-shadow">
      <CardHeader>
        <CardTitle className="text-2xl">Crear sala</CardTitle>
      </CardHeader>
      <CardContent>
        <form onSubmit={handleCreateRoom} className="space-y-4">
          <div className="space-y-2">
            <Label htmlFor="create-name">Tu nombre</Label>
            <Input
              id="create-name"
              type="text"
              placeholder="Ej: María"
              value={name}
              onChange={(e) => setName(e.target.value)}
              required
              disabled={loading}
              className="text-base"
            />
          </div>
          <Button
            type="submit"
            size="lg"
            disabled={loading}
            className="w-full text-base font-semibold bg-primary hover:bg-primary/90 text-primary-foreground"
          >
            {loading ? 'Creando...' : 'Crear sala'}
          </Button>
          <div className="text-center pt-2">
            <button
              type="button"
              onClick={onToggle}
              disabled={loading}
              className="text-sm text-muted-foreground hover:text-foreground hover:underline transition-colors disabled:opacity-50"
            >
              ¿Quieres unirte a una sala?
            </button>
          </div>
        </form>
      </CardContent>
    </Card>
  )
}