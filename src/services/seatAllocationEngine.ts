import {
  AllocatedSeatRecord,
  SeatAllocationRules,
  SeatBlock,
  SeatInventoryItem,
  TicketSeatAvailabilitySummary,
  TicketType,
} from '../types';

export const DEFAULT_SEAT_ALLOCATION_RULES: SeatAllocationRules = {
  allowSplitAcrossBlocks: false,
  preferExactBlockFit: false,
};

/**
 * Checks whether a ticket uses Admin-configured dynamic seat blocks.
 * General admission tickets (isAssignedSeating === false) remain quantity-based.
 */
export function hasActiveSeatBlocks(ticket?: Pick<TicketType, 'isAssignedSeating' | 'seatBlocks'> | null): boolean {
  if (!ticket) return false;
  if (ticket.isAssignedSeating === false) return false;
  return Array.isArray(ticket.seatBlocks) && ticket.seatBlocks.length > 0;
}

/**
 * Parses a human-entered seat list or range string into individual seat numbers.
 * Examples:
 *  - "1, 2" -> ["1", "2"]
 *  - "10, 11, 12, 13" -> ["10", "11", "12", "13"]
 *  - "10-13" -> ["10", "11", "12", "13"]
 *  - "1-2, 5, 6" -> ["1", "2", "5", "6"]
 */
export function parseSeatNumbersInput(raw: string): string[] {
  if (!raw || !raw.trim()) return [];
  const results: string[] = [];
  const seen = new Set<string>();

  const tokens = raw
    .split(/[,\n;]+/)
    .map((t) => t.trim())
    .filter(Boolean);

  for (const token of tokens) {
    const rangeMatch = token.match(/^(\d+)\s*-\s*(\d+)$/);
    if (rangeMatch) {
      const start = parseInt(rangeMatch[1], 10);
      const end = parseInt(rangeMatch[2], 10);
      if (Number.isFinite(start) && Number.isFinite(end)) {
        const step = start <= end ? 1 : -1;
        const count = Math.min(200, Math.abs(end - start) + 1);
        for (let i = 0; i < count; i++) {
          const val = String(start + i * step);
          if (!seen.has(val)) {
            seen.add(val);
            results.push(val);
          }
        }
        continue;
      }
    }

    if (!seen.has(token)) {
      seen.add(token);
      results.push(token);
    }
  }

  return results;
}

/**
 * Parses a group combination pattern such as:
 *  - "2 + 2 + 4 + 2" -> [2, 2, 4, 2]
 *  - "4 + 2 + 2" -> [4, 2, 2]
 *  - "6, 3, 2" -> [6, 3, 2]
 */
export function parseGroupSizesPattern(pattern: string): number[] {
  if (!pattern || !pattern.trim()) return [];
  return pattern
    .split(/[+,;\s]+/)
    .map((part) => parseInt(part.trim(), 10))
    .filter((num) => Number.isFinite(num) && num > 0 && num <= 200);
}

/**
 * Converts a 0-based index into a block letter label: 0 -> "A", 1 -> "B", ..., 26 -> "AA"
 */
export function indexToBlockLabel(index: number): string {
  let n = Math.max(0, index);
  let label = '';
  while (n >= 0) {
    label = String.fromCharCode((n % 26) + 65) + label;
    n = Math.floor(n / 26) - 1;
  }
  return `Block ${label}`;
}

/**
 * Creates a single SeatBlock from an array of seat numbers.
 */
export function createSeatBlockFromSeatNumbers(params: {
  ticketId: string;
  blockId?: string;
  blockName: string;
  grandstand: string;
  section: string;
  row?: string;
  displayOrder: number;
  seatNumbers: (string | number)[];
}): SeatBlock {
  const cleanBlockName = params.blockName.trim() || indexToBlockLabel(params.displayOrder - 1);
  const blockId =
    params.blockId ||
    `blk-${params.ticketId || 'tkt'}-${cleanBlockName.toLowerCase().replace(/[^a-z0-9]+/g, '-')}-${params.displayOrder}`;
  const grandstand = params.grandstand.trim() || params.section.trim() || 'Main Grandstand';
  const section = params.section.trim() || grandstand;
  const row = params.row?.trim() || 'Row A';

  const seats: SeatInventoryItem[] = params.seatNumbers.map((rawSeat, idx) => {
    const seatStr = String(rawSeat).trim();
    const parsedNum = /^\d+$/.test(seatStr) ? parseInt(seatStr, 10) : undefined;
    return {
      id: `seat-${blockId}-${seatStr.replace(/[^a-zA-Z0-9_-]/g, '')}-${idx + 1}`,
      blockId,
      blockName: cleanBlockName,
      grandstand,
      section,
      row,
      seatNumber: seatStr,
      numericSeat: parsedNum,
      sequenceIndex: idx,
      status: 'available',
    };
  });

  return {
    id: blockId,
    name: cleanBlockName,
    grandstand,
    section,
    row,
    displayOrder: params.displayOrder,
    seats,
  };
}

/**
 * Builds an array of SeatBlocks from a group size pattern like "2 + 2 + 4 + 2".
 * By default inserts a numbering gap (default 2) between separate blocks so
 * e.g. 2 + 2 + 4 + 2 produces:
 *  - Block A: 1, 2
 *  - Block B: 5, 6
 *  - Block C: 9, 10, 11, 12 (or custom seat numbers)
 *  - Block D: 15, 16
 */
export function buildSeatBlocksFromPattern(params: {
  ticketId: string;
  pattern: string | number[];
  grandstand: string;
  section: string;
  row?: string;
  startSeatNumber?: number;
  gapBetweenBlocks?: number;
  existingBlocksCount?: number;
}): SeatBlock[] {
  const groupSizes =
    typeof params.pattern === 'string'
      ? parseGroupSizesPattern(params.pattern)
      : params.pattern.filter((n) => Number.isFinite(n) && n > 0);

  if (groupSizes.length === 0) return [];

  const gap = typeof params.gapBetweenBlocks === 'number' ? Math.max(0, params.gapBetweenBlocks) : 2;
  let currentSeatNum = typeof params.startSeatNumber === 'number' ? Math.max(1, params.startSeatNumber) : 1;
  const baseIndex = typeof params.existingBlocksCount === 'number' ? Math.max(0, params.existingBlocksCount) : 0;

  return groupSizes.map((size, idx) => {
    const displayOrder = baseIndex + idx + 1;
    const blockName = indexToBlockLabel(baseIndex + idx);
    const seatNumbers: number[] = [];
    for (let s = 0; s < size; s++) {
      seatNumbers.push(currentSeatNum + s);
    }
    currentSeatNum += size + gap;

    return createSeatBlockFromSeatNumbers({
      ticketId: params.ticketId,
      blockName,
      grandstand: params.grandstand,
      section: params.section,
      row: params.row,
      displayOrder,
      seatNumbers,
    });
  });
}

/**
 * Automatically releases any seat holds in a block array whose holdExpiresAt timestamp has passed.
 * Returns both the normalized blocks and whether any expired holds were released.
 */
export function releaseExpiredSeatHoldsInBlocks(
  blocks: SeatBlock[] | undefined,
  nowMs: number = Date.now()
): { blocks: SeatBlock[]; releasedCount: number } {
  if (!Array.isArray(blocks) || blocks.length === 0) {
    return { blocks: [], releasedCount: 0 };
  }

  let releasedCount = 0;

  const updatedBlocks = blocks
    .slice()
    .sort((a, b) => (a.displayOrder ?? 1) - (b.displayOrder ?? 1))
    .map((block, bIdx) => {
      const seats = (Array.isArray(block.seats) ? block.seats : []).map((seat, sIdx) => {
        const numericSeat =
          typeof seat.numericSeat === 'number'
            ? seat.numericSeat
            : /^\d+$/.test(String(seat.seatNumber || '').trim())
              ? parseInt(String(seat.seatNumber).trim(), 10)
              : undefined;

        if (seat.status === 'held' && seat.holdExpiresAt) {
          const expMs = new Date(seat.holdExpiresAt).getTime();
          if (Number.isFinite(expMs) && expMs <= nowMs) {
            releasedCount++;
            return {
              ...seat,
              numericSeat,
              sequenceIndex: typeof seat.sequenceIndex === 'number' ? seat.sequenceIndex : sIdx,
              status: 'available' as const,
              reservationId: undefined,
              reservationReference: undefined,
              holdExpiresAt: undefined,
            };
          }
        }

        return {
          ...seat,
          numericSeat,
          sequenceIndex: typeof seat.sequenceIndex === 'number' ? seat.sequenceIndex : sIdx,
        };
      });

      return {
        ...block,
        displayOrder: typeof block.displayOrder === 'number' ? block.displayOrder : bIdx + 1,
        seats,
      };
    });

  return { blocks: updatedBlocks, releasedCount };
}

/**
 * Checks whether a seat is available for allocation right now.
 * If excludeReservationId is provided, seats currently held by that same reservation
 * are treated as available so a customer re-verifying or updating their own cart hold works seamlessly.
 */
function isSeatAvailableForRequest(
  seat: SeatInventoryItem,
  nowMs: number,
  excludeReservationId?: string
): boolean {
  if (seat.status === 'available') return true;
  if (seat.status === 'held') {
    if (excludeReservationId && seat.reservationId === excludeReservationId) {
      return true;
    }
    if (seat.holdExpiresAt) {
      const expMs = new Date(seat.holdExpiresAt).getTime();
      if (Number.isFinite(expMs) && expMs <= nowMs) {
        return true;
      }
    }
  }
  return false;
}

/**
 * Finds all contiguous runs of available seats inside a single SeatBlock.
 * Two available seats inside a block are contiguous if:
 *  1. They are adjacent in the block's configured seat order (no sold/held/disabled seat between them), AND
 *  2. If both seat numbers are integers, their numbers are consecutive (n and n + 1).
 */
export function getContiguousAvailableRunsInBlock(
  block: SeatBlock,
  nowMs: number = Date.now(),
  excludeReservationId?: string
): SeatInventoryItem[][] {
  const orderedSeats = (Array.isArray(block.seats) ? block.seats : [])
    .slice()
    .sort((a, b) => (a.sequenceIndex ?? 0) - (b.sequenceIndex ?? 0));

  const runs: SeatInventoryItem[][] = [];
  let currentRun: SeatInventoryItem[] = [];

  for (let i = 0; i < orderedSeats.length; i++) {
    const seat = orderedSeats[i];
    const available = isSeatAvailableForRequest(seat, nowMs, excludeReservationId);

    if (!available) {
      if (currentRun.length > 0) {
        runs.push(currentRun);
        currentRun = [];
      }
      continue;
    }

    if (currentRun.length === 0) {
      currentRun.push(seat);
    } else {
      const prevSeat = currentRun[currentRun.length - 1];
      const isSequenceAdjacent = (seat.sequenceIndex ?? i) === (prevSeat.sequenceIndex ?? i - 1) + 1;
      const bothNumeric =
        typeof prevSeat.numericSeat === 'number' && typeof seat.numericSeat === 'number';
      const isNumericConsecutive = bothNumeric
        ? seat.numericSeat === prevSeat.numericSeat! + 1
        : true;

      if (isSequenceAdjacent && isNumericConsecutive) {
        currentRun.push(seat);
      } else {
        runs.push(currentRun);
        currentRun = [seat];
      }
    }
  }

  if (currentRun.length > 0) {
    runs.push(currentRun);
  }

  return runs;
}

/**
 * Reconciles a ticket's seatBlocks so that its total available seats match `targetAvailableQuantity`
 * and total capacity matches `targetCapacity` when an admin manually edits ticket count.
 * Preserves all sold and held seats untouched.
 */
export function reconcileSeatBlocksWithTargetQuantity(
  ticket: TicketType,
  targetAvailableQuantity: number,
  targetCapacity?: number,
  nowMs: number = Date.now()
): SeatBlock[] {
  const { blocks } = releaseExpiredSeatHoldsInBlocks(ticket.seatBlocks, nowMs);
  const desiredAvail = Math.max(0, Math.round(Number(targetAvailableQuantity) || 0));

  let currentAvail = 0;
  let maxNumericSeat = 0;
  for (const blk of blocks) {
    for (const s of blk.seats) {
      if (s.status === 'available') currentAvail++;
      const num =
        typeof s.numericSeat === 'number'
          ? s.numericSeat
          : /^\d+$/.test(String(s.seatNumber || '').trim())
          ? parseInt(String(s.seatNumber).trim(), 10)
          : 0;
      if (num > maxNumericSeat) maxNumericSeat = num;
    }
  }

  let workingBlocks = blocks.map((b) => ({
    ...b,
    seats: [...b.seats],
  }));

  if (desiredAvail < currentAvail) {
    // Remove excess available seats starting from the last block backwards
    let toRemove = currentAvail - desiredAvail;
    for (let bIdx = workingBlocks.length - 1; bIdx >= 0 && toRemove > 0; bIdx--) {
      const blk = workingBlocks[bIdx];
      const keptSeats: SeatInventoryItem[] = [];
      for (let sIdx = blk.seats.length - 1; sIdx >= 0; sIdx--) {
        const seat = blk.seats[sIdx];
        if (toRemove > 0 && seat.status === 'available') {
          toRemove--;
        } else {
          keptSeats.unshift(seat);
        }
      }
      workingBlocks[bIdx] = {
        ...blk,
        seats: keptSeats.map((s, idx) => ({ ...s, sequenceIndex: idx })),
      };
    }
    workingBlocks = workingBlocks
      .filter((b) => b.seats.length > 0)
      .map((b, idx) => ({ ...b, displayOrder: idx + 1 }));
  } else if (desiredAvail > currentAvail) {
    // Add the additional available seats either to the last block or a new block
    const toAdd = desiredAvail - currentAvail;
    const defaultGs =
      ticket.motorsportDetails?.grandstand ||
      ticket.sportsDetails?.stand ||
      ticket.section ||
      ticket.name ||
      'Main Grandstand';
    const defaultSec =
      ticket.motorsportDetails?.seatingSection ||
      ticket.concertDetails?.seatingSection ||
      ticket.sportsDetails?.section ||
      ticket.section ||
      'Main Section';

    if (workingBlocks.length === 0) {
      const seatNums: number[] = [];
      for (let i = 1; i <= toAdd; i++) seatNums.push(i);
      workingBlocks = [
        createSeatBlockFromSeatNumbers({
          ticketId: ticket.id,
          blockName: 'Block A',
          grandstand: defaultGs,
          section: defaultSec,
          row: 'Row A',
          displayOrder: 1,
          seatNumbers: seatNums,
        }),
      ];
    } else {
      const lastIdx = workingBlocks.length - 1;
      const lastBlock = workingBlocks[lastIdx];
      const baseSeq = lastBlock.seats.length;
      const addedSeats: SeatInventoryItem[] = [];
      for (let i = 1; i <= toAdd; i++) {
        const nextNum = maxNumericSeat + i;
        const seatStr = String(nextNum);
        addedSeats.push({
          id: `seat-${lastBlock.id}-${seatStr}-${Date.now()}-${i}`,
          blockId: lastBlock.id,
          blockName: lastBlock.name,
          grandstand: lastBlock.grandstand || defaultGs,
          section: lastBlock.section || defaultSec,
          row: lastBlock.row || 'Row A',
          seatNumber: seatStr,
          numericSeat: nextNum,
          sequenceIndex: baseSeq + i - 1,
          status: 'available',
        });
      }
      workingBlocks[lastIdx] = {
        ...lastBlock,
        seats: [...lastBlock.seats, ...addedSeats],
      };
    }
  }

  return workingBlocks;
}

export interface TicketAdminFlags {
  limitedTicketsOnly: boolean;
  outOfStock: boolean;
  sellingFast: boolean;
  bestValue: boolean;
  hideWhenOutOfStock: boolean;
  statusOverride?: 'available' | 'low_inventory' | 'sold_out';
}

const FLAG_KEYS = {
  LIMITED: '__flag_limited_only',
  OUT_OF_STOCK: '__flag_out_of_stock',
  SELLING_FAST: '__flag_selling_fast',
  BEST_VALUE: '__flag_best_value',
  HIDE_OUT_OF_STOCK: '__flag_hide_out_of_stock',
  STATUS_OVERRIDE: '__flag_status_override',
} as const;

export function isInternalFlagAttribute(attr?: { label?: string } | null): boolean {
  return Boolean(attr?.label && attr.label.startsWith('__flag_'));
}

export function getPublicCustomAttributes(
  attrs?: { label: string; value: string }[]
): { label: string; value: string }[] {
  if (!Array.isArray(attrs)) return [];
  return attrs.filter((a) => a && !isInternalFlagAttribute(a));
}

export function getTicketFlags(
  ticket?: Pick<TicketType, 'status' | 'availableQuantity' | 'customAttributes'> | null
): TicketAdminFlags {
  if (!ticket) {
    return {
      limitedTicketsOnly: false,
      outOfStock: false,
      sellingFast: false,
      bestValue: false,
      hideWhenOutOfStock: false,
    };
  }
  const map = new Map<string, string>();
  if (Array.isArray(ticket.customAttributes)) {
    for (const attr of ticket.customAttributes) {
      if (attr && typeof attr.label === 'string' && attr.label.startsWith('__flag_')) {
        map.set(attr.label, String(attr.value || ''));
      }
    }
  }

  const rawOverride = map.get(FLAG_KEYS.STATUS_OVERRIDE);
  const statusOverride =
    rawOverride === 'available' || rawOverride === 'low_inventory' || rawOverride === 'sold_out'
      ? rawOverride
      : undefined;

  const explicitOutOfStock =
    map.get(FLAG_KEYS.OUT_OF_STOCK) === 'true' || statusOverride === 'sold_out';
  const explicitLimited =
    map.get(FLAG_KEYS.LIMITED) === 'true' || statusOverride === 'low_inventory';

  return {
    limitedTicketsOnly:
      explicitLimited || (!statusOverride && ticket.status === 'low_inventory'),
    outOfStock:
      explicitOutOfStock ||
      ticket.status === 'sold_out' ||
      Number(ticket.availableQuantity ?? 0) <= 0,
    sellingFast: map.get(FLAG_KEYS.SELLING_FAST) === 'true',
    bestValue: map.get(FLAG_KEYS.BEST_VALUE) === 'true',
    hideWhenOutOfStock: map.get(FLAG_KEYS.HIDE_OUT_OF_STOCK) === 'true',
    statusOverride,
  };
}

export function applyTicketFlags<
  T extends Pick<TicketType, 'status' | 'availableQuantity' | 'customAttributes'>
>(
  ticket: T,
  patch: Partial<TicketAdminFlags>
): T {
  const current = getTicketFlags(ticket);
  const next: TicketAdminFlags = {
    ...current,
    ...patch,
  };

  // Keep status and flags mutually consistent when toggled
  let nextStatus: TicketType['status'] = ticket.status;
  if (patch.outOfStock === true || patch.statusOverride === 'sold_out') {
    next.outOfStock = true;
    next.statusOverride = 'sold_out';
    nextStatus = 'sold_out';
  } else if (patch.outOfStock === false && current.outOfStock) {
    next.outOfStock = false;
    if (next.limitedTicketsOnly) {
      next.statusOverride = 'low_inventory';
      nextStatus = 'low_inventory';
    } else {
      next.statusOverride = 'available';
      nextStatus = 'available';
    }
  }

  if (patch.limitedTicketsOnly === true || patch.statusOverride === 'low_inventory') {
    next.limitedTicketsOnly = true;
    if (!next.outOfStock) {
      next.statusOverride = 'low_inventory';
      nextStatus = 'low_inventory';
    }
  } else if (patch.limitedTicketsOnly === false && current.limitedTicketsOnly) {
    next.limitedTicketsOnly = false;
    if (!next.outOfStock) {
      next.statusOverride = 'available';
      nextStatus = 'available';
    }
  }

  if (patch.statusOverride === 'available') {
    next.outOfStock = false;
    next.limitedTicketsOnly = false;
    next.statusOverride = 'available';
    nextStatus = 'available';
  }

  const publicAttrs = getPublicCustomAttributes(ticket.customAttributes);
  const flagAttrs: { label: string; value: string }[] = [];

  if (next.limitedTicketsOnly) {
    flagAttrs.push({ label: FLAG_KEYS.LIMITED, value: 'true' });
  }
  if (next.outOfStock) {
    flagAttrs.push({ label: FLAG_KEYS.OUT_OF_STOCK, value: 'true' });
  }
  if (next.sellingFast) {
    flagAttrs.push({ label: FLAG_KEYS.SELLING_FAST, value: 'true' });
  }
  if (next.bestValue) {
    flagAttrs.push({ label: FLAG_KEYS.BEST_VALUE, value: 'true' });
  }
  if (next.hideWhenOutOfStock) {
    flagAttrs.push({ label: FLAG_KEYS.HIDE_OUT_OF_STOCK, value: 'true' });
  }
  if (next.statusOverride) {
    flagAttrs.push({ label: FLAG_KEYS.STATUS_OVERRIDE, value: next.statusOverride });
  }

  // If admin marks ticket as available/in-stock while availableQuantity was 0, ensure at least 1 or keep manual quantity
  return {
    ...ticket,
    status: nextStatus,
    customAttributes: [...publicAttrs, ...flagAttrs],
  };
}

function resolveSyncedTicketStatus(
  ticket: TicketType,
  availableCount: number,
  autoLowThreshold: number
): TicketType['status'] {
  const flags = getTicketFlags(ticket);
  if (flags.statusOverride === 'sold_out' || flags.outOfStock) {
    return 'sold_out';
  }
  if (availableCount <= 0) {
    return 'sold_out';
  }
  if (flags.statusOverride === 'low_inventory' || flags.limitedTicketsOnly || ticket.status === 'low_inventory') {
    return 'low_inventory';
  }
  if (flags.statusOverride === 'available') {
    return 'available';
  }
  if (ticket.status === 'sold_out' && availableCount > 0) {
    return 'sold_out';
  }
  return availableCount < autoLowThreshold ? 'low_inventory' : 'available';
}

/**
 * Synchronizes ticket.capacity, ticket.availableQuantity, and ticket.status from its seatBlocks.
 * For tickets without seatBlocks (or General Admission), returns the ticket with normalized status.
 */
export function syncTicketCountsFromSeatBlocks(
  ticket: TicketType,
  nowMs: number = Date.now(),
  options?: { preserveManualCountsIfMismatch?: boolean }
): TicketType {
  if (!hasActiveSeatBlocks(ticket)) {
    const avail = Math.max(0, Number(ticket.availableQuantity ?? 0));
    const cap = Math.max(avail, Number(ticket.capacity ?? avail));
    const status = resolveSyncedTicketStatus(ticket, avail, 30);
    return {
      ...ticket,
      availableQuantity: avail,
      capacity: cap,
      status,
    };
  }

  let { blocks } = releaseExpiredSeatHoldsInBlocks(ticket.seatBlocks, nowMs);
  let totalSeats = 0;
  let availableSeats = 0;

  for (const blk of blocks) {
    for (const seat of blk.seats) {
      totalSeats++;
      if (seat.status === 'available') {
        availableSeats++;
      }
    }
  }

  // If the caller explicitly indicates the admin edited availableQuantity directly and it differs from blocks,
  // reconcile the seatBlocks to match the admin's requested availableQuantity.
  const requestedAvail = Number(ticket.availableQuantity);
  if (
    options?.preserveManualCountsIfMismatch &&
    Number.isFinite(requestedAvail) &&
    requestedAvail >= 0 &&
    Math.round(requestedAvail) !== availableSeats
  ) {
    blocks = reconcileSeatBlocksWithTargetQuantity(
      { ...ticket, seatBlocks: blocks },
      Math.round(requestedAvail),
      Number(ticket.capacity),
      nowMs
    );
    totalSeats = 0;
    availableSeats = 0;
    for (const blk of blocks) {
      for (const seat of blk.seats) {
        totalSeats++;
        if (seat.status === 'available') {
          availableSeats++;
        }
      }
    }
  }

  const manualCap = Number(ticket.capacity);
  const resolvedCapacity =
    options?.preserveManualCountsIfMismatch && Number.isFinite(manualCap) && manualCap > totalSeats
      ? Math.round(manualCap)
      : totalSeats;

  const status = resolveSyncedTicketStatus(ticket, availableSeats, 10);

  return {
    ...ticket,
    seatBlocks: blocks,
    capacity: Math.max(availableSeats, resolvedCapacity),
    availableQuantity: availableSeats,
    status,
  };
}

/**
 * Computes complete real-time seat inventory & group availability summary for a ticket.
 */
export function computeTicketSeatSummary(
  ticket: TicketType,
  options?: { excludeReservationId?: string; nowMs?: number }
): TicketSeatAvailabilitySummary {
  const nowMs = options?.nowMs ?? Date.now();
  const excludeReservationId = options?.excludeReservationId;
  const maxOrderCap = Math.max(1, Number(ticket.maxPerOrder || 8));

  // General Admission or quantity-only ticket without seatBlocks
  if (!hasActiveSeatBlocks(ticket)) {
    const availableSeats = Math.max(0, Number(ticket.availableQuantity || 0));
    const totalSeats = Math.max(availableSeats, Number(ticket.capacity || availableSeats));
    const soldSeats = Math.max(0, totalSeats - availableSeats);
    const maxTogether = Math.min(maxOrderCap, availableSeats);
    const validQuantities: number[] = [];
    for (let q = 1; q <= maxTogether; q++) {
      validQuantities.push(q);
    }

    return {
      hasConfiguredSeatBlocks: false,
      isGeneralAdmission: !ticket.isAssignedSeating,
      totalSeats,
      availableSeats,
      heldSeats: 0,
      soldSeats,
      disabledSeats: 0,
      availableGroupSizes: availableSeats > 0 ? [availableSeats] : [],
      groupBreakdownLabel: availableSeats > 0 ? `${availableSeats}` : '0',
      maxTogetherQuantity: maxTogether,
      maxAllocatableQuantity: maxTogether,
      validQuantities,
      togetherQuantities: validQuantities,
      sectionBreakdown: [
        {
          section: ticket.section || 'General Admission',
          grandstand: ticket.motorsportDetails?.grandstand || ticket.section || 'General Admission',
          total: totalSeats,
          available: availableSeats,
          held: 0,
          sold: soldSeats,
          disabled: 0,
          groupSizes: availableSeats > 0 ? [availableSeats] : [],
        },
      ],
    };
  }

  const { blocks } = releaseExpiredSeatHoldsInBlocks(ticket.seatBlocks, nowMs);
  const allowSplit = Boolean(ticket.seatAllocationRules?.allowSplitAcrossBlocks);

  let totalSeats = 0;
  let availableSeats = 0;
  let heldSeats = 0;
  let soldSeats = 0;
  let disabledSeats = 0;
  const availableGroupSizes: number[] = [];

  const sectionMap = new Map<
    string,
    {
      section: string;
      grandstand: string;
      total: number;
      available: number;
      held: number;
      sold: number;
      disabled: number;
      groupSizes: number[];
    }
  >();

  for (const block of blocks) {
    const secKey = `${block.grandstand || ticket.section}::${block.section || ticket.section}`;
    if (!sectionMap.has(secKey)) {
      sectionMap.set(secKey, {
        section: block.section || ticket.section || 'Main Section',
        grandstand: block.grandstand || ticket.motorsportDetails?.grandstand || ticket.section || 'Grandstand',
        total: 0,
        available: 0,
        held: 0,
        sold: 0,
        disabled: 0,
        groupSizes: [],
      });
    }
    const secEntry = sectionMap.get(secKey)!;

    for (const seat of block.seats) {
      totalSeats++;
      secEntry.total++;

      if (isSeatAvailableForRequest(seat, nowMs, excludeReservationId)) {
        availableSeats++;
        secEntry.available++;
      } else if (seat.status === 'held') {
        heldSeats++;
        secEntry.held++;
      } else if (seat.status === 'sold') {
        soldSeats++;
        secEntry.sold++;
      } else if (seat.status === 'disabled') {
        disabledSeats++;
        secEntry.disabled++;
      }
    }

    const runs = getContiguousAvailableRunsInBlock(block, nowMs, excludeReservationId);
    for (const run of runs) {
      if (run.length > 0) {
        availableGroupSizes.push(run.length);
        secEntry.groupSizes.push(run.length);
      }
    }
  }

  const maxContiguousRun =
    availableGroupSizes.length > 0 ? Math.max(...availableGroupSizes) : 0;
  const maxTogetherQuantity = Math.min(maxOrderCap, maxContiguousRun);
  const maxAllocatableQuantity = allowSplit
    ? Math.min(maxOrderCap, availableSeats)
    : maxTogetherQuantity;

  const togetherQuantities: number[] = [];
  for (let q = 1; q <= maxTogetherQuantity; q++) {
    togetherQuantities.push(q);
  }

  const validQuantities: number[] = [];
  for (let q = 1; q <= maxAllocatableQuantity; q++) {
    validQuantities.push(q);
  }

  return {
    hasConfiguredSeatBlocks: true,
    isGeneralAdmission: false,
    totalSeats,
    availableSeats,
    heldSeats,
    soldSeats,
    disabledSeats,
    availableGroupSizes,
    groupBreakdownLabel:
      availableGroupSizes.length > 0 ? availableGroupSizes.join(' + ') : '0 (No seats available)',
    maxTogetherQuantity,
    maxAllocatableQuantity,
    validQuantities,
    togetherQuantities,
    sectionBreakdown: Array.from(sectionMap.values()),
  };
}

export interface SeatAllocationResult {
  canAllocate: boolean;
  isSeatedTogether: boolean;
  allocatedSeats: AllocatedSeatRecord[];
  allocatedSeatIds: string[];
  primaryBlockName?: string;
  primaryGrandstand?: string;
  primarySection?: string;
  reason?: string;
  summary: TicketSeatAvailabilitySummary;
}

/**
 * Deterministic Automatic Seat Allocation Engine.
 *
 * Strategy:
 * 1. Release/ignore expired holds.
 * 2. Scan seat blocks in displayOrder (Block A, Block B, Block C, ...).
 * 3. Extract contiguous runs of available seats inside each block.
 * 4. Prioritize a single contiguous run with length >= requestedQuantity:
 *    - If preferExactBlockFit is enabled, prefer exact length === requestedQuantity first, then smallest run >= requestedQuantity.
 *    - Otherwise (default), pick the first block in displayOrder that has a contiguous run >= requestedQuantity
 *      and allocate the first requestedQuantity adjacent seats from that run.
 *      (Matches Scenario A/B: 1 ticket takes Seat 1 from Block A [1,2], leaving [2]; next request for 2 skips Block A [2]
 *       and allocates [5, 6] from Block B. Matches Scenario C: 2 tickets from 4 + 2 + 2 allocates [1, 2] from Block A [1,2,3,4], leaving [3, 4].)
 * 5. Never split across separate blocks unless ticket.seatAllocationRules.allowSplitAcrossBlocks === true.
 */
export function findBestSeatAllocation(
  ticket: TicketType,
  requestedQuantity: number,
  options?: { excludeReservationId?: string; nowMs?: number }
): SeatAllocationResult {
  const nowMs = options?.nowMs ?? Date.now();
  const excludeReservationId = options?.excludeReservationId;
  const qty = Math.floor(Number(requestedQuantity || 0));
  const summary = computeTicketSeatSummary(ticket, { excludeReservationId, nowMs });

  const flags = getTicketFlags(ticket);
  if (ticket.status === 'sold_out' || flags.outOfStock) {
    return {
      canAllocate: false,
      isSeatedTogether: false,
      allocatedSeats: [],
      allocatedSeatIds: [],
      reason: `${ticket.name} is currently out of stock.`,
      summary,
    };
  }

  if (!Number.isFinite(qty) || qty < 1) {
    return {
      canAllocate: false,
      isSeatedTogether: false,
      allocatedSeats: [],
      allocatedSeatIds: [],
      reason: 'Requested ticket quantity must be at least 1.',
      summary,
    };
  }

  const maxOrderCap = Math.max(1, Number(ticket.maxPerOrder || 8));
  if (qty > maxOrderCap) {
    return {
      canAllocate: false,
      isSeatedTogether: false,
      allocatedSeats: [],
      allocatedSeatIds: [],
      reason: `Maximum ${maxOrderCap} tickets allowed per order for ${ticket.name}.`,
      summary,
    };
  }

  // General Admission or ticket without configured seatBlocks
  if (!hasActiveSeatBlocks(ticket)) {
    if (summary.availableSeats < qty) {
      return {
        canAllocate: false,
        isSeatedTogether: false,
        allocatedSeats: [],
        allocatedSeatIds: [],
        reason:
          summary.availableSeats <= 0
            ? `${ticket.name} is currently sold out.`
            : `Only ${summary.availableSeats} ticket(s) remaining for ${ticket.name}.`,
        summary,
      };
    }

    return {
      canAllocate: true,
      isSeatedTogether: true,
      allocatedSeats: [],
      allocatedSeatIds: [],
      primaryGrandstand: ticket.motorsportDetails?.grandstand || ticket.section,
      primarySection: ticket.section,
      summary,
    };
  }

  const { blocks } = releaseExpiredSeatHoldsInBlocks(ticket.seatBlocks, nowMs);
  const rules = ticket.seatAllocationRules || DEFAULT_SEAT_ALLOCATION_RULES;

  interface CandidateRun {
    block: SeatBlock;
    blockOrder: number;
    runIndex: number;
    seats: SeatInventoryItem[];
  }

  const candidateRuns: CandidateRun[] = [];
  blocks.forEach((block, bIdx) => {
    const runs = getContiguousAvailableRunsInBlock(block, nowMs, excludeReservationId);
    runs.forEach((run, rIdx) => {
      if (run.length > 0) {
        candidateRuns.push({
          block,
          blockOrder: block.displayOrder ?? bIdx + 1,
          runIndex: rIdx,
          seats: run,
        });
      }
    });
  });

  // 1. Look for a single contiguous run with length >= qty (seated together in the same block)
  const eligibleSingleRuns = candidateRuns.filter((c) => c.seats.length >= qty);

  if (eligibleSingleRuns.length > 0) {
    if (rules.preferExactBlockFit) {
      eligibleSingleRuns.sort((a, b) => {
        const aExact = a.seats.length === qty ? 0 : 1;
        const bExact = b.seats.length === qty ? 0 : 1;
        if (aExact !== bExact) return aExact - bExact;
        if (a.seats.length !== b.seats.length) return a.seats.length - b.seats.length;
        if (a.blockOrder !== b.blockOrder) return a.blockOrder - b.blockOrder;
        return a.runIndex - b.runIndex;
      });
    } else {
      eligibleSingleRuns.sort((a, b) => {
        if (a.blockOrder !== b.blockOrder) return a.blockOrder - b.blockOrder;
        return a.runIndex - b.runIndex;
      });
    }

    const chosenRun = eligibleSingleRuns[0];
    const selectedSeats = chosenRun.seats.slice(0, qty);
    const allocatedSeats: AllocatedSeatRecord[] = selectedSeats.map((s) => ({
      seatId: s.id,
      blockId: chosenRun.block.id,
      blockName: chosenRun.block.name,
      grandstand: s.grandstand || chosenRun.block.grandstand || ticket.section,
      section: s.section || chosenRun.block.section || ticket.section,
      row: s.row || chosenRun.block.row || 'Row A',
      seatNumber: String(s.seatNumber),
    }));

    return {
      canAllocate: true,
      isSeatedTogether: true,
      allocatedSeats,
      allocatedSeatIds: allocatedSeats.map((s) => s.seatId),
      primaryBlockName: chosenRun.block.name,
      primaryGrandstand: chosenRun.block.grandstand || ticket.section,
      primarySection: chosenRun.block.section || ticket.section,
      summary,
    };
  }

  // 2. No single contiguous block can fit `qty` seats together.
  // Check if splitting across blocks is permitted by admin rules.
  if (!rules.allowSplitAcrossBlocks) {
    const areaLabel =
      ticket.motorsportDetails?.grandstand || ticket.section || ticket.name;
    const reason =
      summary.availableSeats <= 0
        ? `${ticket.name} is currently sold out.`
        : summary.maxTogetherQuantity > 0
          ? `Cannot allocate ${qty} contiguous seats together in ${areaLabel}. Up to ${summary.maxTogetherQuantity} ${summary.maxTogetherQuantity === 1 ? 'seat is' : 'seats are'} available together.`
          : `No contiguous seat blocks available for ${qty} tickets in ${areaLabel}.`;

    return {
      canAllocate: false,
      isSeatedTogether: false,
      allocatedSeats: [],
      allocatedSeatIds: [],
      reason,
      summary,
    };
  }

  // 3. When allowSplitAcrossBlocks === true, combine the best available runs in block order
  if (summary.availableSeats < qty) {
    return {
      canAllocate: false,
      isSeatedTogether: false,
      allocatedSeats: [],
      allocatedSeatIds: [],
      reason: `Insufficient total seats available for ${ticket.name}. Available: ${summary.availableSeats}, requested: ${qty}.`,
      summary,
    };
  }

  // Sort runs by largest contiguous group first, then block displayOrder
  const splitRuns = candidateRuns.slice().sort((a, b) => {
    if (b.seats.length !== a.seats.length) return b.seats.length - a.seats.length;
    if (a.blockOrder !== b.blockOrder) return a.blockOrder - b.blockOrder;
    return a.runIndex - b.runIndex;
  });

  const allocatedSeats: AllocatedSeatRecord[] = [];
  for (const run of splitRuns) {
    for (const s of run.seats) {
      if (allocatedSeats.length >= qty) break;
      allocatedSeats.push({
        seatId: s.id,
        blockId: run.block.id,
        blockName: run.block.name,
        grandstand: s.grandstand || run.block.grandstand || ticket.section,
        section: s.section || run.block.section || ticket.section,
        row: s.row || run.block.row || 'Row A',
        seatNumber: String(s.seatNumber),
      });
    }
    if (allocatedSeats.length >= qty) break;
  }

  return {
    canAllocate: allocatedSeats.length === qty,
    isSeatedTogether: false,
    allocatedSeats,
    allocatedSeatIds: allocatedSeats.map((s) => s.seatId),
    primaryBlockName: allocatedSeats[0]?.blockName,
    primaryGrandstand: allocatedSeats[0]?.grandstand || ticket.section,
    primarySection: allocatedSeats[0]?.section || ticket.section,
    summary,
  };
}

/**
 * Atomically allocates and marks seats as 'held' on a TicketType for a reservation.
 * If the reservation already held seats on this ticket, those prior holds are refreshed/replaced cleanly.
 */
export function allocateAndHoldSeatsOnTicket(
  ticket: TicketType,
  requestedQuantity: number,
  holdContext: {
    reservationId: string;
    reservationReference: string;
    expiresAt: string;
    customerEmail?: string;
    nowMs?: number;
  }
): {
  success: boolean;
  updatedTicket: TicketType;
  allocatedSeats: AllocatedSeatRecord[];
  allocatedSeatIds: string[];
  isSeatedTogether: boolean;
  error?: string;
  summary: TicketSeatAvailabilitySummary;
} {
  const nowMs = holdContext.nowMs ?? Date.now();

  // First release any expired holds AND any previous hold belonging to the same reservationId on this ticket
  let baseTicket = ticket;
  if (hasActiveSeatBlocks(ticket)) {
    const { blocks } = releaseExpiredSeatHoldsInBlocks(ticket.seatBlocks, nowMs);
    const cleanedBlocks = blocks.map((blk) => ({
      ...blk,
      seats: blk.seats.map((seat) =>
        seat.status === 'held' && seat.reservationId === holdContext.reservationId
          ? {
              ...seat,
              status: 'available' as const,
              reservationId: undefined,
              reservationReference: undefined,
              holdExpiresAt: undefined,
              customerEmail: undefined,
            }
          : seat
      ),
    }));
    baseTicket = syncTicketCountsFromSeatBlocks({
      ...ticket,
      seatBlocks: cleanedBlocks,
    }, nowMs);
  }

  const allocation = findBestSeatAllocation(baseTicket, requestedQuantity, {
    excludeReservationId: holdContext.reservationId,
    nowMs,
  });

  if (!allocation.canAllocate) {
    return {
      success: false,
      updatedTicket: baseTicket,
      allocatedSeats: [],
      allocatedSeatIds: [],
      isSeatedTogether: false,
      error: allocation.reason || `Unable to allocate ${requestedQuantity} seat(s) for ${ticket.name}.`,
      summary: allocation.summary,
    };
  }

  // If General Admission / no seatBlocks, simply decrement availableQuantity
  if (!hasActiveSeatBlocks(baseTicket)) {
    const nextAvailable = Math.max(0, baseTicket.availableQuantity - requestedQuantity);
    const nextStatus: TicketType['status'] =
      nextAvailable <= 0 ? 'sold_out' : nextAvailable < 30 ? 'low_inventory' : 'available';
    const updatedTicket: TicketType = {
      ...baseTicket,
      availableQuantity: nextAvailable,
      status: nextStatus,
      updatedAt: new Date(nowMs).toISOString(),
    };
    return {
      success: true,
      updatedTicket,
      allocatedSeats: [],
      allocatedSeatIds: [],
      isSeatedTogether: true,
      summary: computeTicketSeatSummary(updatedTicket, { nowMs }),
    };
  }

  const selectedIdSet = new Set(allocation.allocatedSeatIds);
  const nowIso = new Date(nowMs).toISOString();

  const updatedBlocks = (baseTicket.seatBlocks || []).map((blk) => ({
    ...blk,
    seats: blk.seats.map((seat) => {
      if (selectedIdSet.has(seat.id)) {
        return {
          ...seat,
          status: 'held' as const,
          reservationId: holdContext.reservationId,
          reservationReference: holdContext.reservationReference,
          holdExpiresAt: holdContext.expiresAt,
          customerEmail: holdContext.customerEmail,
          allocatedAt: nowIso,
        };
      }
      return seat;
    }),
  }));

  const updatedTicket = syncTicketCountsFromSeatBlocks(
    {
      ...baseTicket,
      seatBlocks: updatedBlocks,
      updatedAt: nowIso,
    },
    nowMs
  );

  return {
    success: true,
    updatedTicket,
    allocatedSeats: allocation.allocatedSeats,
    allocatedSeatIds: allocation.allocatedSeatIds,
    isSeatedTogether: allocation.isSeatedTogether,
    summary: computeTicketSeatSummary(updatedTicket, { nowMs }),
  };
}

/**
 * Releases held seats matching `reservationId` (or specific `seatIds`) back to 'available'.
 */
export function releaseHeldSeatsOnTicket(
  ticket: TicketType,
  params: {
    reservationId?: string;
    seatIds?: string[];
    fallbackQuantityToRestore?: number;
    nowMs?: number;
  }
): { updatedTicket: TicketType; releasedSeatsCount: number } {
  const nowMs = params.nowMs ?? Date.now();

  if (!hasActiveSeatBlocks(ticket)) {
    const restoreQty = Math.max(0, Number(params.fallbackQuantityToRestore || 0));
    const nextAvailable = Math.min(
      Math.max(ticket.capacity || 0, ticket.availableQuantity + restoreQty),
      ticket.availableQuantity + restoreQty
    );
    const updatedTicket = syncTicketCountsFromSeatBlocks(
      {
        ...ticket,
        availableQuantity: nextAvailable,
        updatedAt: new Date(nowMs).toISOString(),
      },
      nowMs
    );
    return { updatedTicket, releasedSeatsCount: restoreQty };
  }

  const { blocks } = releaseExpiredSeatHoldsInBlocks(ticket.seatBlocks, nowMs);
  const targetIdSet = new Set(params.seatIds || []);
  let releasedSeatsCount = 0;

  const updatedBlocks = blocks.map((blk) => ({
    ...blk,
    seats: blk.seats.map((seat) => {
      const matchesRes =
        Boolean(params.reservationId) && seat.reservationId === params.reservationId;
      const matchesSeatId = targetIdSet.size > 0 && targetIdSet.has(seat.id);

      if (seat.status === 'held' && (matchesRes || matchesSeatId)) {
        releasedSeatsCount++;
        return {
          ...seat,
          status: 'available' as const,
          reservationId: undefined,
          reservationReference: undefined,
          holdExpiresAt: undefined,
          customerEmail: undefined,
        };
      }
      return seat;
    }),
  }));

  const updatedTicket = syncTicketCountsFromSeatBlocks(
    {
      ...ticket,
      seatBlocks: updatedBlocks,
      updatedAt: new Date(nowMs).toISOString(),
    },
    nowMs
  );

  return { updatedTicket, releasedSeatsCount };
}

/**
 * Permanently confirms allocated seats as 'sold' when payment completes.
 * Supports confirming seats already held by `reservationId` or `seatIds`, or allocating fresh seats if needed.
 */
export function confirmAllocatedSeatsOnTicket(
  ticket: TicketType,
  params: {
    reservationId?: string;
    seatIds?: string[];
    quantity: number;
    orderId: string;
    orderNumber: string;
    customerEmail?: string;
    nowMs?: number;
  }
): {
  updatedTicket: TicketType;
  confirmedSeats: AllocatedSeatRecord[];
} {
  const nowMs = params.nowMs ?? Date.now();
  const nowIso = new Date(nowMs).toISOString();

  if (!hasActiveSeatBlocks(ticket)) {
    return {
      updatedTicket: syncTicketCountsFromSeatBlocks(ticket, nowMs),
      confirmedSeats: [],
    };
  }

  const { blocks } = releaseExpiredSeatHoldsInBlocks(ticket.seatBlocks, nowMs);
  const requestedSeatIds = new Set(params.seatIds || []);
  const confirmedSeats: AllocatedSeatRecord[] = [];

  // First check if seats are already held by this reservationId or seatIds
  const matchingSeatIds = new Set<string>();
  for (const blk of blocks) {
    for (const seat of blk.seats) {
      if (seat.status === 'sold' && seat.orderId === params.orderId) {
        matchingSeatIds.add(seat.id);
      } else if (
        seat.status !== 'sold' &&
        seat.status !== 'disabled' &&
        ((requestedSeatIds.size > 0 && requestedSeatIds.has(seat.id)) ||
          (params.reservationId && seat.reservationId === params.reservationId))
      ) {
        matchingSeatIds.add(seat.id);
      }
    }
  }

  // If fewer seats were held than requested (e.g., direct checkout or expired hold), allocate remaining seats automatically
  if (matchingSeatIds.size < params.quantity) {
    const needed = params.quantity - matchingSeatIds.size;
    const alloc = findBestSeatAllocation(
      { ...ticket, seatBlocks: blocks },
      needed,
      { excludeReservationId: params.reservationId, nowMs }
    );
    for (const sid of alloc.allocatedSeatIds) {
      matchingSeatIds.add(sid);
    }
  }

  const updatedBlocks = blocks.map((blk) => ({
    ...blk,
    seats: blk.seats.map((seat) => {
      if (matchingSeatIds.has(seat.id)) {
        confirmedSeats.push({
          seatId: seat.id,
          blockId: blk.id,
          blockName: blk.name,
          grandstand: seat.grandstand || blk.grandstand || ticket.section,
          section: seat.section || blk.section || ticket.section,
          row: seat.row || blk.row || 'Row A',
          seatNumber: String(seat.seatNumber),
        });
        return {
          ...seat,
          status: 'sold' as const,
          orderId: params.orderId,
          orderNumber: params.orderNumber,
          customerEmail: params.customerEmail || seat.customerEmail,
          holdExpiresAt: undefined,
          allocatedAt: seat.allocatedAt || nowIso,
        };
      }
      return seat;
    }),
  }));

  const updatedTicket = syncTicketCountsFromSeatBlocks(
    {
      ...ticket,
      seatBlocks: updatedBlocks,
      updatedAt: nowIso,
    },
    nowMs
  );

  return {
    updatedTicket,
    confirmedSeats,
  };
}

/**
 * Releases sold seats back to 'available' when an order is refunded by an Admin.
 */
export function releaseSoldSeatsOnTicketForRefund(
  ticket: TicketType,
  params: {
    orderId: string;
    orderNumber?: string;
    fallbackQuantityToRestore?: number;
    nowMs?: number;
  }
): { updatedTicket: TicketType; restockedCount: number } {
  const nowMs = params.nowMs ?? Date.now();
  const nowIso = new Date(nowMs).toISOString();

  if (!hasActiveSeatBlocks(ticket)) {
    const restoreQty = Math.max(0, Number(params.fallbackQuantityToRestore || 0));
    const nextAvailable = Math.min(
      Math.max(ticket.capacity || 0, ticket.availableQuantity + restoreQty),
      ticket.availableQuantity + restoreQty
    );
    return {
      updatedTicket: syncTicketCountsFromSeatBlocks(
        {
          ...ticket,
          availableQuantity: nextAvailable,
          updatedAt: nowIso,
        },
        nowMs
      ),
      restockedCount: restoreQty,
    };
  }

  let restockedCount = 0;
  const updatedBlocks = (ticket.seatBlocks || []).map((blk) => ({
    ...blk,
    seats: blk.seats.map((seat) => {
      const matchesOrder =
        seat.status === 'sold' &&
        (seat.orderId === params.orderId ||
          (Boolean(params.orderNumber) && seat.orderNumber === params.orderNumber));
      if (matchesOrder) {
        restockedCount++;
        return {
          ...seat,
          status: 'available' as const,
          orderId: undefined,
          orderNumber: undefined,
          reservationId: undefined,
          reservationReference: undefined,
          holdExpiresAt: undefined,
          customerEmail: undefined,
        };
      }
      return seat;
    }),
  }));

  return {
    updatedTicket: syncTicketCountsFromSeatBlocks(
      {
        ...ticket,
        seatBlocks: updatedBlocks,
        updatedAt: nowIso,
      },
      nowMs
    ),
    restockedCount,
  };
}

/**
 * Generates clean, customer-facing availability messaging without exposing
 * internal seat numbers, sold seats, or block IDs.
 *
 * Examples:
 *  - "2 seats available together — North Grandstand"
 *  - "4 seats available together — North Grandstand"
 *  - "General Admission — Open Standing Access"
 */
export function formatCustomerSeatAvailabilityHeadline(
  ticket: TicketType,
  requestedQuantity?: number,
  options?: { excludeReservationId?: string }
): {
  headline: string;
  sublabel: string;
  togetherBadges: string[];
  canFulfillRequested: boolean;
  isSeatedTogether: boolean;
} {
  const areaName =
    ticket.motorsportDetails?.grandstand ||
    ticket.concertDetails?.seatingSection ||
    ticket.sportsDetails?.stand ||
    ticket.section ||
    ticket.name;

  const summary = computeTicketSeatSummary(ticket, {
    excludeReservationId: options?.excludeReservationId,
  });

  if (!ticket.isAssignedSeating) {
    const reqQty = requestedQuantity && requestedQuantity > 0 ? requestedQuantity : 1;
    const canFulfill = summary.availableSeats >= reqQty;
    return {
      headline:
        summary.availableSeats > 0
          ? `General Admission available — ${areaName}`
          : `Sold Out — ${areaName}`,
      sublabel: 'Quantity-based entry pass · No assigned seat required',
      togetherBadges:
        summary.availableSeats > 0
          ? [`Up to ${summary.maxAllocatableQuantity} tickets per order`]
          : [],
      canFulfillRequested: canFulfill,
      isSeatedTogether: true,
    };
  }

  if (summary.availableSeats <= 0) {
    return {
      headline: `Sold Out — ${areaName}`,
      sublabel: 'All seat blocks in this category are currently allocated',
      togetherBadges: [],
      canFulfillRequested: false,
      isSeatedTogether: false,
    };
  }

  const reqQty =
    requestedQuantity && requestedQuantity > 0
      ? requestedQuantity
      : Math.min(2, summary.maxTogetherQuantity || 1);

  const alloc = findBestSeatAllocation(ticket, reqQty, {
    excludeReservationId: options?.excludeReservationId,
  });

  // Build clean customer-facing badges like "2 tickets available together", "4 tickets available together"
  const distinctTogetherOptions = summary.togetherQuantities.filter(
    (q) => q === 1 || q === 2 || q === 3 || q === 4 || q === 6 || q === summary.maxTogetherQuantity
  );
  const togetherBadges = distinctTogetherOptions.map((q) =>
    q === 1 ? '1 seat available' : `${q} tickets available together`
  );

  if (alloc.canAllocate && alloc.isSeatedTogether) {
    const displayQty =
      requestedQuantity && requestedQuantity > 0
        ? requestedQuantity
        : summary.maxTogetherQuantity;
    const seatWord = displayQty === 1 ? 'seat' : 'seats';
    return {
      headline:
        displayQty === 1
          ? `1 seat available — ${areaName}`
          : `${displayQty} ${seatWord} available together — ${areaName}`,
      sublabel: 'Automatic adjacent seat allocation guaranteed',
      togetherBadges,
      canFulfillRequested: true,
      isSeatedTogether: true,
    };
  }

  if (alloc.canAllocate && !alloc.isSeatedTogether) {
    return {
      headline: `${reqQty} seats available (split across blocks) — ${areaName}`,
      sublabel: `Up to ${summary.maxTogetherQuantity} ${summary.maxTogetherQuantity === 1 ? 'seat' : 'seats'} available together in a single block`,
      togetherBadges,
      canFulfillRequested: true,
      isSeatedTogether: false,
    };
  }

  // Cannot fulfill requestedQuantity
  const maxT = summary.maxTogetherQuantity;
  return {
    headline:
      maxT > 1
        ? `${maxT} seats available together — ${areaName}`
        : `1 seat available — ${areaName}`,
    sublabel:
      maxT > 0
        ? `Maximum ${maxT} ${maxT === 1 ? 'seat' : 'contiguous seats together'} currently available in ${areaName}`
        : `No contiguous block available for ${reqQty} seats`,
    togetherBadges,
    canFulfillRequested: false,
    isSeatedTogether: false,
  };
}
