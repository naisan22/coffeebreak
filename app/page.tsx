"use client"

import { useState } from "react"
import { Coffee } from "lucide-react"
import { CreateRoomCard } from "@/components/create-room-card"
import { JoinRoomCard } from "@/components/join-room-card"

export default function HomePage() {
  const [showCreateRoom, setShowCreateRoom] = useState(false)

  return (
    <div className="min-h-screen flex flex-col">
      {/* Header */}
      <header className="w-full py-6 px-4">
        <div className="max-w-6xl mx-auto flex items-center gap-3">
          <Coffee className="w-8 h-8 text-primary" strokeWidth={2} />
          <h1 className="text-2xl font-semibold text-foreground">Coffee Break</h1>
        </div>
      </header>

      {/* Main Content */}
      <main className="flex-1 flex items-center justify-center px-4 py-12">
        <div className="w-full max-w-md space-y-6">
          <div className="text-center space-y-3 mb-8">
            <h2 className="text-4xl md:text-5xl font-bold text-foreground text-balance leading-tight">Team Autonomy</h2>
          </div>

          {showCreateRoom ? (
            <CreateRoomCard onToggle={() => setShowCreateRoom(false)} />
          ) : (
            <JoinRoomCard onToggle={() => setShowCreateRoom(true)} />
          )}
        </div>
      </main>

      {/* Footer */}
      <footer className="w-full py-6 px-4">
        <div className="max-w-6xl mx-auto text-center">
          <p className="text-sm text-muted-foreground">Hecho con ❤️ para el equipo Autonomy</p>
        </div>
      </footer>
    </div>
  )
}
