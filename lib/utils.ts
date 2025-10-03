import { clsx, type ClassValue } from "clsx"
import { twMerge } from "tailwind-merge"

export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs))
}

export const generateRoomCode = () => {
  const chars = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ'
  let result = ''
  for (let i = 0; i < 6; i++) {
    result += chars.charAt(Math.floor(Math.random() * chars.length))
  }
  return result
}

export const secondsLeft = (startedAt?: string | null, total = 20) => {
  if (!startedAt) return total
  const t = Math.max(0, total - Math.floor((Date.now() - new Date(startedAt).getTime()) / 1000))
  return t
}
