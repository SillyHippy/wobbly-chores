/**
 * World (Pocket-Love room-box) API types — Phase 1, immersive-world-design.md §2/§6.
 *
 * These mirror the JSON shapes served by server/src/world.routes.ts (the `data`
 * payload inside the standard envelope). One home, many themed rooms: a kid owns
 * `WorldRoom`s, buys furniture once into ownership, and places owned items on the
 * 6×6 room grid. Storing an item back to the tray removes only its placement —
 * ownership never reverts.
 *
 * Types only; no imports from screens.
 */
import type { Balances, PetSummary } from './types'

export type FurnitureReaction = 'nap' | 'eat' | 'spin' | 'none'

/** One row of the v1 furniture catalog (server table `furniture_items`). */
export interface FurnitureItem {
  slug: string
  name: string
  priceCp: number
  /** Footprint on the room grid, cells. Flip swaps w/h for non-square items. */
  w: number
  h: number
  /** Art key — equals the slug in v1. */
  artKey: string
  reaction: FurnitureReaction
}

/** A room the kid owns (server table `kid_rooms`). */
export interface WorldRoom {
  id: string
  themeSlug: string
  name: string
  sortOrder: number
  /** null for the free starter rooms (stored as '' server-side). */
  purchasedAt: string | null
  isStarter: boolean
}

/** A furniture item standing in a room (server table `room_placements`). */
export interface WorldPlacement {
  id: string
  roomId: string
  itemSlug: string
  /** Grid cell of the item's top-left corner, 0-based. */
  gx: number
  gy: number
  flipped: boolean
  updatedAt: string
}

export interface WorldGrid {
  w: number
  h: number
}

/** GET /api/v1/world — the whole scene in one round-trip. */
export interface WorldResponse {
  rooms: WorldRoom[]
  /** Keyed by room id; every owned room id is present (empty array when bare). */
  placementsByRoom: Record<string, WorldPlacement[]>
  furnitureCatalog: FurnitureItem[]
  /** Slugs of owned furniture — placed or in the tray. */
  ownedFurniture: string[]
  balances: Balances
  /** Game coins left to spend: cp_earned − world spends. Tier progress untouched. */
  spendableCp: number
  pet: PetSummary | null
  grid: WorldGrid
}

/** POST /api/v1/world/rooms — buy a themed room (CP deducted atomically). */
export interface RoomBuyResponse {
  room: WorldRoom
  spendableCp: number
}

/** POST /api/v1/world/furniture/buy — buy furniture into ownership. */
export interface FurnitureBuyResponse {
  item: { slug: string; name: string; priceCp: number }
  spendableCp: number
}

/** POST /api/v1/world/rooms/:id/placements — place or move an owned item. */
export interface PlacementResponse {
  placement: WorldPlacement
}

/** DELETE /api/v1/world/placements/:id — store an item back to the tray. */
export interface StorePlacementResponse {
  stored: boolean
}
