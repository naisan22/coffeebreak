"use client";

import { useState, useEffect, use, useCallback } from "react";
import { Coffee, LogOut, Plus, Check } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { supabase } from "@/lib/supabase-client";
import { submitFact, checkRoomExists, generateGameRounds } from "@/app/actions";
import { redirect } from "next/navigation";
import Link from "next/link";

interface Props {
  params: Promise<{ code: string }>;
}

interface Participant {
  id: string;
  name: string;
  fact_count: number;
  is_owner?: boolean;
}

interface Room {
  id: string;
  code: string;
  status: string;
  facts_per_user: number;
  answer_seconds: number;
  current_round_index: number;
}

export default function CollectPage({ params }: Props) {
  const { code } = use(params);
  const roomCode = code.toUpperCase();
  const [room, setRoom] = useState<Room | null>(null);
  const [participants, setParticipants] = useState<Participant[]>([]);
  const [currentFact, setCurrentFact] = useState("");
  const [myFacts, setMyFacts] = useState<string[]>([]);
  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState("");
  const [currentUserId, setCurrentUserId] = useState<string>("");
  const [currentUserFactCount, setCurrentUserFactCount] = useState(0);
  const [isOwner, setIsOwner] = useState(false);
  const [loadingTimeout, setLoadingTimeout] = useState(false);

  const totalFactsRequired = room?.facts_per_user || 3;
  const isComplete = currentUserFactCount >= totalFactsRequired;
  const allPlayersComplete = participants.every(
    (p) => p.fact_count >= totalFactsRequired
  );

  const checkRoom = useCallback(async () => {
    console.log("🏠 Checking room with code:", code);

    try {
      const roomData = await checkRoomExists(code);
      console.log("📊 Room data received:", roomData);

      if (!roomData) {
        console.log("❌ Room not found, redirecting to home");
        redirect("/");
        return;
      }

      console.log("🎯 Room status:", roomData.status);

      if (roomData.status !== "collecting") {
        if (roomData.status === "playing") {
          console.log("🎮 Redirecting to play page");
          redirect(`/room/${code}/play`);
        } else if (roomData.status === "completed") {
          console.log("🏁 Redirecting to results page");
          redirect(`/room/${code}/results`);
        } else {
          console.log("🔄 Redirecting back to lobby");
          redirect(`/room/${code}`);
        }
        return;
      }

      console.log("✅ Room is in collecting status, setting room state");
      setRoom(roomData);
    } catch (error) {
      console.error("💥 Error checking room:", error);
      setError("Error al verificar la sala");
    }
  }, [code]);

  useEffect(() => {
    console.log("🔍 Collect page: Starting initialization for code:", code);

    const storedUserData = localStorage.getItem("coffeegame_participant");
    console.log("👤 Stored user data:", storedUserData);

    if (!storedUserData) {
      console.log("❌ No user data found, redirecting to room");
      redirect(`/room/${code}`);
      return;
    }

    try {
      const userData = JSON.parse(storedUserData);
      console.log("✅ Parsed user data:", userData);
      setCurrentUserId(userData.id);
      setIsOwner(userData.is_owner || false);
      checkRoom();
    } catch (error) {
      console.error("❌ Error parsing user data:", error);
      redirect(`/room/${code}`);
    }
  }, [code, checkRoom]);

  const fetchParticipants = useCallback(async () => {
    if (!room) return;

    try {
      console.log("👥 Fetching participants for room:", room.id);

      const { data, error } = await supabase
        .from("participants")
        .select("id, name, fact_count, is_owner")
        .eq("room_id", room.id);

      if (error) {
        console.error("❌ Error fetching participants:", error);
        throw error;
      }

      console.log("✅ Participants data:", data);
      setParticipants(data || []);

      // Update current user's fact count
      const currentUser = data?.find((p) => p.id === currentUserId);
      if (currentUser) {
        console.log("👤 Current user found:", currentUser);
        setCurrentUserFactCount(currentUser.fact_count || 0);
      } else {
        console.log("❌ Current user not found in participants");
      }
    } catch (error) {
      console.error("💥 Error fetching participants:", error);
      setError(
        "Error al cargar participantes. Es posible que necesites ejecutar la migración de la base de datos."
      );
    }
  }, [room, currentUserId]);

  const fetchMyFacts = useCallback(async () => {
    if (!room || !currentUserId) return;

    try {
      const { data, error } = await supabase
        .from("facts")
        .select("text")
        .eq("participant_id", currentUserId)
        .order("created_at", { ascending: true });

      if (error) throw error;

      setMyFacts(data?.map((f) => f.text) || []);
    } catch (error) {
      console.error("Error fetching my facts:", error);
    }
  }, [room, currentUserId]);

  useEffect(() => {
    if (!room) return;

    // Subscribe to broadcast events
    const channel = supabase.channel(`collect_${room.id}`, {
      config: {
        broadcast: { self: true },
      },
    });

    channel
      .on("broadcast", { event: "fact_added" }, () => {
        fetchParticipants();
        fetchMyFacts();
      })
      .on("broadcast", { event: "game_started" }, () => {
        window.location.href = `/room/${code}/play`;
      })
      .subscribe();

    // Initial fetch
    fetchParticipants();
    fetchMyFacts();

    return () => {
      supabase.removeChannel(channel);
    };
  }, [room, code, fetchParticipants, fetchMyFacts]);

  const handleAddFact = async () => {
    const fact = currentFact.trim();
    if (!fact || !currentUserId || currentUserFactCount >= totalFactsRequired)
      return;

    console.log("📝 Adding fact:", fact, "for user:", currentUserId);
    setIsLoading(true);
    setError("");

    try {
      const result = await submitFact(currentUserId, fact);
      console.log("📊 Submit result:", result);

      if (result.success) {
        console.log("✅ Fact submitted successfully");
        setCurrentFact("");
        setCurrentUserFactCount((prev) => prev + 1);
        setMyFacts((prev) => [...prev, fact]);
      } else {
        console.error("❌ Submit failed:", result.error);
        setError(result.error || "Error al enviar dato curioso");
      }
    } catch (error) {
      console.error("💥 Error submitting fact:", error);
      setError("Error de conexión. Verifica tu internet e intenta nuevamente.");
    } finally {
      setIsLoading(false);
    }
  };

  const handleKeyPress = (e: React.KeyboardEvent) => {
    if (e.key === "Enter") {
      handleAddFact();
    }
  };

  const handleStartGame = async () => {
    if (!isOwner || !room || !allPlayersComplete) return;

    console.log("🎯 Starting game - generating rounds first...");

    try {
      // First, generate the game rounds
      console.log("🎲 Generating game rounds for room:", room.id);
      const roundsResult = await generateGameRounds({ roomId: room.id });

      console.log(
        "✅ Rounds generated successfully, count:",
        roundsResult.totalRounds
      );

      // The generateGameRounds function already updates the room status,
      // so we don't need to do it again here

      // Send broadcast notification
      try {
        await supabase.channel(`collect_${room.id}`).send({
          type: "broadcast",
          event: "game_started",
          payload: { room_id: room.id },
        });
        console.log("📡 Game started broadcast sent");
      } catch (broadcastError) {
        console.error("❌ Broadcast error:", broadcastError);
        // Don't fail for broadcast errors
      }
    } catch (error) {
      console.error("💥 Error starting game:", error);
      setError(
        `Error al iniciar el juego: ${
          error instanceof Error ? error.message : "Error desconocido"
        }`
      );
    }
  };

  if (!room) {
    return (
      <div className="min-h-screen bg-neutral-50 flex items-center justify-center">
        <div className="text-center">
          <div className="animate-spin rounded-full h-12 w-12 border-b-2 border-amber-600 mx-auto mb-4"></div>
          <p className="text-amber-800 mb-2">Cargando sala...</p>
          {error && (
            <div className="bg-red-100 border border-red-300 rounded-lg p-4 mt-4 max-w-md">
              <p className="text-red-800 text-sm mb-3">{error}</p>
              <Button
                onClick={() => (window.location.href = `/room/${code}`)}
                className="bg-amber-600 hover:bg-amber-700"
              >
                Volver al lobby
              </Button>
            </div>
          )}
          {loadingTimeout && !error && (
            <div className="mt-4">
              <Button
                onClick={() => window.location.reload()}
                className="bg-amber-600 hover:bg-amber-700 mr-2"
              >
                Refrescar página
              </Button>
              <Button
                onClick={() => (window.location.href = `/room/${code}`)}
                variant="outline"
              >
                Volver al lobby
              </Button>
            </div>
          )}
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-neutral-50 flex flex-col">
      {/* Header */}
      <header className="bg-background border-b border-border px-4 py-4">
        <div className="max-w-4xl mx-auto flex items-center justify-between">
          <div className="flex items-center gap-3">
            <Coffee className="h-6 w-6 text-primary" />
            <div>
              <h1 className="text-xl font-bold text-foreground">
                Sala {roomCode}
              </h1>
              <p className="text-sm text-muted-foreground">Añadiendo datos</p>
            </div>
          </div>
          <Link href="/">
            <Button variant="ghost" size="sm">
              <LogOut className="h-4 w-4 mr-2" />
              Salir
            </Button>
          </Link>
        </div>
      </header>

      {/* Main Content */}
      <main className="flex-1 px-4 py-8">
        <div className="max-w-4xl mx-auto">
          <div className="grid gap-6 lg:grid-cols-2">
            {/* Left Column - My Facts */}
            <div className="space-y-6">
              <Card>
                <CardHeader>
                  <CardTitle className="text-lg">
                    Introduce tus {totalFactsRequired} datos curiosos
                  </CardTitle>
                </CardHeader>
                <CardContent className="space-y-4">
                  {!isComplete ? (
                    <div className="flex gap-2">
                      <Input
                        placeholder="Escribe un dato curioso sobre ti..."
                        value={currentFact}
                        onChange={(e) => setCurrentFact(e.target.value)}
                        onKeyPress={handleKeyPress}
                        disabled={isComplete || isLoading}
                        className="flex-1"
                      />
                      <Button
                        onClick={handleAddFact}
                        disabled={
                          !currentFact.trim() || isComplete || isLoading
                        }
                        size="icon"
                      >
                        <Plus className="h-4 w-4" />
                      </Button>
                    </div>
                  ) : (
                    <div className="flex items-center gap-2 text-green-600 bg-green-50 p-3 rounded-lg">
                      <Check className="h-5 w-5" />
                      <span className="font-medium">
                        ¡Listo! Espera a los demás.
                      </span>
                    </div>
                  )}

                  {/* Error Message */}
                  {error && (
                    <div className="text-red-600 text-sm bg-red-50 p-3 rounded-lg">
                      <p className="font-medium">Error:</p>
                      <p>{error}</p>
                      <p className="text-xs mt-2 text-red-500">
                        Si el problema persiste, es posible que necesites
                        ejecutar la migración de la base de datos.
                      </p>
                    </div>
                  )}

                  {/* My Facts List */}
                  {myFacts.length > 0 && (
                    <div className="space-y-2">
                      <p className="text-sm font-medium text-muted-foreground">
                        Tus datos ({myFacts.length}/{totalFactsRequired}):
                      </p>
                      <ul className="space-y-2">
                        {myFacts.map((fact, index) => (
                          <li
                            key={index}
                            className="flex items-start gap-2 text-sm bg-muted p-3 rounded-lg"
                          >
                            <span className="font-semibold text-primary min-w-[1.5rem]">
                              {index + 1}.
                            </span>
                            <span className="text-foreground">{fact}</span>
                          </li>
                        ))}
                      </ul>
                    </div>
                  )}
                </CardContent>
              </Card>
            </div>

            {/* Right Column - Progress List */}
            <div className="space-y-6">
              <Card>
                <CardHeader>
                  <CardTitle className="text-lg">Progreso del equipo</CardTitle>
                </CardHeader>
                <CardContent>
                  <ul className="space-y-3">
                    {participants.map((participant) => (
                      <li
                        key={participant.id}
                        className="flex items-center justify-between p-3 bg-muted rounded-lg"
                      >
                        <span className="font-medium text-foreground">
                          {participant.name}
                          {participant.id === currentUserId && " (tú)"}
                        </span>
                        <div className="flex items-center gap-2">
                          <span
                            className={`text-sm font-medium ${
                              participant.fact_count >= totalFactsRequired
                                ? "text-green-600"
                                : "text-amber-600"
                            }`}
                          >
                            {participant.fact_count}/{totalFactsRequired} datos
                          </span>
                          {participant.fact_count >= totalFactsRequired ? (
                            <Check className="h-4 w-4 text-green-600" />
                          ) : (
                            <div className="h-4 w-4 rounded-full border-2 border-amber-500 animate-pulse" />
                          )}
                        </div>
                      </li>
                    ))}
                  </ul>
                </CardContent>
              </Card>

              {/* Owner Controls */}
              {isOwner && (
                <Card>
                  <CardContent className="pt-6">
                    <Button
                      className="w-full"
                      disabled={!allPlayersComplete}
                      size="lg"
                      onClick={handleStartGame}
                    >
                      Iniciar juego
                    </Button>
                    {!allPlayersComplete && (
                      <p className="text-xs text-muted-foreground text-center mt-3">
                        Esperando a que todos completen sus datos
                      </p>
                    )}
                  </CardContent>
                </Card>
              )}
            </div>
          </div>

          {/* Instructions */}
          <p className="text-sm text-muted-foreground text-center mt-6">
            Cada jugador debe añadir {totalFactsRequired} datos. Cuando todos
            estén listos, el juego comenzará.
          </p>
        </div>
      </main>

      {/* Footer */}
      <footer className="border-t border-border py-4 px-4">
        <p className="text-center text-sm text-muted-foreground">
          Hecho con ❤️ para el equipo Autonomy
        </p>
      </footer>
    </div>
  );
}
