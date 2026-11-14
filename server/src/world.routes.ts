/**
 * World routes — the /api/v1/world surface (immersive-world-design.md §6 Phase 1).
 *
 * One round-trip GET for the whole scene, plus room purchase, furniture placement
 * and store-back. All member-role (requireAuth — kids and parents alike may visit
 * their world); writes rely on the app-level idempotency-key machinery for POSTs.
 *
 * CURRENCY RULE: only CP (game coins) is ever touched here, only on an explicit
 * kid purchase, via the world_spends shadow ledger (see rooms.ts — points_ledger
 * has no spendable-CP branch). EP and SC are never read or written by these
 * handlers beyond surfacing balances the client already receives.
 */
import type { Route } from './router'
import { route } from './router'
import { requireAuth } from './auth'
import { jsonResponse, requireString, intField } from './http'
import { audit, computeBalances } from './economy'
import { activePet, hydratePet } from './pets'
import {
  GRID_H,
  GRID_W,
  ROOM_THEMES,
  buyFurniture,
  buyRoomTheme,
  ensureWorldForUser,
  furnitureCatalog,
  ownedFurniture,
  placeFurniture,
  placementsByRoom,
  spendableCp,
  storePlacement,
} from './rooms'
import type { FurnitureItemRow, PlacementRow, RoomRow } from './rooms'

// ---------------------------------------------------------------------------
// Serializers
// ---------------------------------------------------------------------------

function roomJson(r: RoomRow) {
  return {
    id: r.id,
    themeSlug: r.theme_slug,
    name: ROOM_THEMES.find((t) => t.slug === r.theme_slug)?.name ?? r.theme_slug,
    sortOrder: r.sort_order,
    purchasedAt: r.purchased_at === '' ? null : r.purchased_at,
    isStarter: r.purchased_at === '',
  }
}

function placementJson(p: PlacementRow) {
  return {
    id: p.id,
    roomId: p.room_id,
    itemSlug: p.item_slug,
    gx: p.gx,
    gy: p.gy,
    flipped: p.flipped === 1,
    updatedAt: p.updated_at,
  }
}

function catalogJson(f: FurnitureItemRow) {
  return {
    slug: f.slug,
    name: f.name,
    priceCp: f.price_cp,
    w: f.w,
    h: f.h,
    artKey: f.art_key,
    reaction: f.reaction,
  }
}

// ---------------------------------------------------------------------------
// Routes
// ---------------------------------------------------------------------------

export const worldRoutes: Route[] = [
  route('GET', '/api/v1/world', (ctx) => {
    const auth = requireAuth(ctx)
    const rooms = ensureWorldForUser(ctx.db, auth.user.id)
    const byRoom = placementsByRoom(ctx.db, auth.user.id)
    const placementsByRoomJson: Record<string, ReturnType<typeof placementJson>[]> = {}
    for (const room of rooms) {
      placementsByRoomJson[room.id] = (byRoom.get(room.id) ?? []).map(placementJson)
    }
    const pet = activePet(ctx.db, auth.user.id)
    return jsonResponse(
      {
        rooms: rooms.map(roomJson),
        placementsByRoom: placementsByRoomJson,
        furnitureCatalog: furnitureCatalog(ctx.db).map(catalogJson),
        ownedFurniture: [...ownedFurniture(ctx.db, auth.user.id)].sort(),
        balances: computeBalances(ctx.db, auth.user.id, ctx.localDay),
        spendableCp: spendableCp(ctx.db, auth.user.id),
        pet: pet ? hydratePet(ctx.db, pet, ctx.localDay) : null,
        grid: { w: GRID_W, h: GRID_H },
      },
      ctx.requestId,
    )
  }),

  route('POST', '/api/v1/world/rooms', (ctx) => {
    const auth = requireAuth(ctx)
    const themeSlug = requireString(ctx.body, 'themeSlug', { min: 3, max: 64 })
    const room = buyRoomTheme(ctx.db, auth.user.id, themeSlug)
    audit(ctx.db, {
      actorId: auth.user.id,
      actorRole: auth.user.role,
      action: 'world.room_buy',
      entityType: 'kid_room',
      entityId: room.id,
      after: { themeSlug, priceCp: ROOM_THEMES.find((t) => t.slug === themeSlug)?.price ?? null },
      requestId: ctx.requestId,
      localDay: ctx.localDay,
    })
    return jsonResponse({ room: roomJson(room), spendableCp: spendableCp(ctx.db, auth.user.id) }, ctx.requestId, 201)
  }),

  route('POST', '/api/v1/world/furniture/buy', (ctx) => {
    const auth = requireAuth(ctx)
    const itemSlug = requireString(ctx.body, 'itemSlug', { min: 3, max: 64 })
    const bought = buyFurniture(ctx.db, auth.user.id, itemSlug)
    audit(ctx.db, {
      actorId: auth.user.id,
      actorRole: auth.user.role,
      action: 'world.furniture_buy',
      entityType: 'furniture',
      entityId: bought.slug,
      after: { itemSlug: bought.slug, priceCp: bought.priceCp },
      requestId: ctx.requestId,
      localDay: ctx.localDay,
    })
    return jsonResponse({ item: bought, spendableCp: spendableCp(ctx.db, auth.user.id) }, ctx.requestId, 201)
  }),

  route('POST', '/api/v1/world/rooms/:id/placements', (ctx) => {
    const auth = requireAuth(ctx)
    const itemSlug = requireString(ctx.body, 'itemSlug', { min: 3, max: 64 })
    const gx = intField(ctx.body, 'gx', -1, 0, 5)
    const gy = intField(ctx.body, 'gy', -1, 0, 5)
    const flipped = ctx.body.flipped === true
    const placement = placeFurniture(ctx.db, auth.user.id, ctx.params.id, itemSlug, gx, gy, flipped)
    return jsonResponse({ placement: placementJson(placement) }, ctx.requestId, 201)
  }),

  route('DELETE', '/api/v1/world/placements/:id', (ctx) => {
    const auth = requireAuth(ctx)
    storePlacement(ctx.db, auth.user.id, ctx.params.id)
    return jsonResponse({ stored: true }, ctx.requestId)
  }),
]
