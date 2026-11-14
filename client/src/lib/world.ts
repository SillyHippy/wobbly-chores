/**
 * World (Pocket-Love room-box) API client — Phase 1.
 *
 * Thin typed wrappers over the shared api.ts request machinery (bearer token,
 * {data} envelope, OfflineError, Idempotency-Key), mirroring
 * server/src/world.routes.ts exactly. Types come from worldTypes.ts, which
 * mirrors the server serializers — no re-decoding here.
 *
 * Writes use fresh idempotency keys (same pattern as api.checkIn / submitClaim).
 * Re-fetching the full world state after a successful write is the caller's
 * job — see ClosetAndPetsScreen's room pane.
 */
import { newIdempotencyKey, request } from './api';
import type {
  FurnitureBuyResponse,
  PlacementResponse,
  RoomBuyResponse,
  StorePlacementResponse,
  WorldResponse
} from './worldTypes';

/** GET /api/v1/world — rooms + placements + catalog + owned + balances in one round-trip. */
export function fetchWorld(): Promise<WorldResponse> {
  return request<WorldResponse>('GET', '/world');
}

/** POST /api/v1/world/rooms — buy a themed room (CP deducted atomically). */
export function buyRoom(themeSlug: string): Promise<RoomBuyResponse> {
  return request<RoomBuyResponse>('POST', '/world/rooms', {
    body: { themeSlug },
    idempotencyKey: newIdempotencyKey()
  });
}

/** POST /api/v1/world/furniture/buy — buy a furniture item into ownership. */
export function buyFurniture(itemSlug: string): Promise<FurnitureBuyResponse> {
  return request<FurnitureBuyResponse>('POST', '/world/furniture/buy', {
    body: { itemSlug },
    idempotencyKey: newIdempotencyKey()
  });
}

/** POST /api/v1/world/rooms/:id/placements — place or move an owned item. */
export function placeFurniture(
  roomId: string,
  placement: { itemSlug: string; gx: number; gy: number; flipped?: boolean }
): Promise<PlacementResponse> {
  return request<PlacementResponse>('POST', `/world/rooms/${encodeURIComponent(roomId)}/placements`, {
    body: {
      itemSlug: placement.itemSlug,
      gx: placement.gx,
      gy: placement.gy,
      flipped: placement.flipped === true
    },
    idempotencyKey: newIdempotencyKey()
  });
}

/** DELETE /api/v1/world/placements/:id — store an item back to the tray. */
export function storePlacement(placementId: string): Promise<StorePlacementResponse> {
  return request<StorePlacementResponse>('DELETE', `/world/placements/${encodeURIComponent(placementId)}`, {
    idempotencyKey: newIdempotencyKey()
  });
}
