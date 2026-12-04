import React, { useState, useMemo, useEffect } from 'react';
import {
  GrandPrixEvent,
  TicketType,
  Order,
  SeatBlock,
  SeatInventoryItem,
} from '../types';
import {
  computeTicketSeatSummary,
  syncTicketCountsFromSeatBlocks,
  buildSeatBlocksFromPattern,
  createSeatBlockFromSeatNumbers,
  parseSeatNumbersInput,
  indexToBlockLabel,
  releaseExpiredSeatHoldsInBlocks,
  findBestSeatAllocation,
  formatCustomerSeatAvailabilityHeadline,
} from '../services/seatAllocationEngine';
import {
  Layers,
  Plus,
  Trash2,
  Edit2,
  ArrowUp,
  ArrowDown,
  Lock,
  Sparkles,
  RefreshCw,
  Eye,
  SlidersHorizontal,
} from 'lucide-react';

interface AdminSeatInventoryManagerProps {
  events: GrandPrixEvent[];
  tickets: TicketType[];
  orders: Order[];
  selectedEventId: string;
  selectedTicketId: string;
  onSelectEventId: (eventId: string) => void;
  onSelectTicketId: (ticketId: string) => void;
  onUpdateTicket: (updatedTicket: TicketType) => Promise<TicketType> | void;
  onInspectOrder: (order: Order) => void;
  onNotify: (message: string) => void;
}

const PRESET_GROUP_COMBINATIONS = [
  '2 + 2 + 4 + 2',
  '2 + 2 + 2 + 2',
  '4 + 2 + 2',
  '3 + 2 + 2',
  '6 + 3 + 2',
  '4 + 4 + 3 + 2',
];

export const AdminSeatInventoryManager: React.FC<AdminSeatInventoryManagerProps> = ({
  events,
  tickets,
  orders,
  selectedEventId,
  selectedTicketId,
  onSelectEventId,
  onSelectTicketId,
  onUpdateTicket,
  onInspectOrder,
  onNotify,
}) => {
  const eventFilteredTickets = useMemo(() => {
    if (!selectedEventId || selectedEventId === 'all') return tickets;
    return tickets.filter((t) => t.eventId === selectedEventId);
  }, [tickets, selectedEventId]);

  const activeTicket = useMemo(() => {
    const direct = tickets.find((t) => t.id === selectedTicketId);
    if (direct && (selectedEventId === 'all' || direct.eventId === selectedEventId)) {
      return direct;
    }
    return eventFilteredTickets[0] || tickets[0] || null;
  }, [tickets, selectedTicketId, selectedEventId, eventFilteredTickets]);

  const activeEvent = useMemo(
    () => (activeTicket ? events.find((e) => e.id === activeTicket.eventId) : undefined),
    [events, activeTicket]
  );

  // Pattern generator state
  const [patternString, setPatternString] = useState<string>('2 + 2 + 4 + 2');
  const [patternGrandstand, setPatternGrandstand] = useState<string>('');
  const [patternSection, setPatternSection] = useState<string>('');
  const [patternRow, setPatternRow] = useState<string>('A');
  const [patternStartSeat, setPatternStartSeat] = useState<number>(1);
  const [patternGap, setPatternGap] = useState<number>(2);

  // Single block creator state
  const [newBlockName, setNewBlockName] = useState<string>('');
  const [newBlockGrandstand, setNewBlockGrandstand] = useState<string>('');
  const [newBlockSection, setNewBlockSection] = useState<string>('');
  const [newBlockRow, setNewBlockRow] = useState<string>('');
  const [newBlockSeatsInput, setNewBlockSeatsInput] = useState<string>('1, 2');

  // Block inline editing state (including seat numbers list)
  const [editingBlockId, setEditingBlockId] = useState<string | null>(null);
  const [editBlockName, setEditBlockName] = useState<string>('');
  const [editBlockGrandstand, setEditBlockGrandstand] = useState<string>('');
  const [editBlockSection, setEditBlockSection] = useState<string>('');
  const [editBlockRow, setEditBlockRow] = useState<string>('');
  const [editBlockSeatsString, setEditBlockSeatsString] = useState<string>('');

  // Individual seat inline editing state
  const [editingSeatId, setEditingSeatId] = useState<string | null>(null);
  const [editingSeatNumberValue, setEditingSeatNumberValue] = useState<string>('');

  // Quick Ticket Price & Count editor state
  const [quickPrice, setQuickPrice] = useState<number>(0);
  const [quickAvailQty, setQuickAvailQty] = useState<number>(0);
  const [quickCapacity, setQuickCapacity] = useState<number>(0);
  const [quickVatIncluded, setQuickVatIncluded] = useState<boolean>(true);
  const [quickVatRate, setQuickVatRate] = useState<number>(5);
  const [isSavingTicketChanges, setIsSavingTicketChanges] = useState<boolean>(false);

  // Per-block add seat input
  const [addSeatInputs, setAddSeatInputs] = useState<Record<string, string>>({});

  // Live allocation simulator quantity
  const [simQuantity, setSimQuantity] = useState<number>(2);

  useEffect(() => {
    if (!activeTicket) return;
    const defaultGs =
      activeTicket.motorsportDetails?.grandstand ||
      activeTicket.sportsDetails?.stand ||
      activeTicket.section ||
      activeTicket.name;
    const defaultSec =
      activeTicket.motorsportDetails?.seatingSection ||
      activeTicket.concertDetails?.seatingSection ||
      activeTicket.sportsDetails?.section ||
      activeTicket.section ||
      'Main Section';

    setPatternGrandstand(defaultGs);
    setPatternSection(defaultSec);
    setNewBlockGrandstand(defaultGs);
    setNewBlockSection(defaultSec);
    const nextIdx = Array.isArray(activeTicket.seatBlocks) ? activeTicket.seatBlocks.length : 0;
    setNewBlockName(indexToBlockLabel(nextIdx));

    const sum = computeTicketSeatSummary(activeTicket);
    setQuickPrice(Number(activeTicket.price) || 0);
    setQuickAvailQty(sum.availableSeats);
    setQuickCapacity(Math.max(sum.totalSeats, Number(activeTicket.capacity) || 0));
    setQuickVatIncluded(activeTicket.vatIncluded ?? true);
    setQuickVatRate(Number(activeTicket.vatRate ?? 5));
    setEditingBlockId(null);
    setEditingSeatId(null);
  }, [
    activeTicket?.id,
    activeTicket?.price,
    activeTicket?.availableQuantity,
    activeTicket?.capacity,
    activeTicket?.vatIncluded,
    activeTicket?.vatRate,
    activeTicket?.seatBlocks,
  ]);

  const seatSummary = useMemo(
    () => (activeTicket ? computeTicketSeatSummary(activeTicket) : null),
    [activeTicket]
  );

  const sortedBlocks = useMemo(() => {
    if (!activeTicket || !Array.isArray(activeTicket.seatBlocks)) return [];
    const { blocks } = releaseExpiredSeatHoldsInBlocks(activeTicket.seatBlocks);
    return [...blocks].sort((a, b) => (a.displayOrder ?? 0) - (b.displayOrder ?? 0));
  }, [activeTicket]);

  const simulationPreview = useMemo(() => {
    if (!activeTicket) return null;
    const alloc = findBestSeatAllocation(activeTicket, simQuantity);
    const customerMsg = formatCustomerSeatAvailabilityHeadline(activeTicket, simQuantity);
    return { alloc, customerMsg };
  }, [activeTicket, simQuantity]);

  if (!activeTicket) {
    return (
      <div className="bg-white border border-[#E2E8F0] rounded-xl p-8 text-center space-y-2">
        <Layers className="w-8 h-8 text-[#123B67] mx-auto" />
        <h3 className="font-sports font-bold text-xl text-[#0B1F3A] uppercase">
          No Ticket Categories Available
        </h3>
        <p className="text-xs text-[#64748B]">
          Create an event and ticket category first to configure dynamic seat blocks and automatic seat allocation.
        </p>
      </div>
    );
  }

  const commitSeatBlocksUpdate = async (
    nextBlocks: SeatBlock[],
    toastMsg: string,
    overrideAssignedSeating?: boolean
  ) => {
    setIsSavingTicketChanges(true);
    try {
      const reindexed = nextBlocks.map((b, idx) => ({
        ...b,
        displayOrder: idx + 1,
      }));
      const updatedTicket = syncTicketCountsFromSeatBlocks({
        ...activeTicket,
        isAssignedSeating:
          overrideAssignedSeating !== undefined
            ? overrideAssignedSeating
            : reindexed.length > 0
            ? true
            : activeTicket.isAssignedSeating,
        seatBlocks: reindexed,
      });
      await onUpdateTicket(updatedTicket);
      onNotify(toastMsg);
    } catch (err: any) {
      onNotify(`Failed to save seat changes: ${err?.message || 'Unknown error'}`);
    } finally {
      setIsSavingTicketChanges(false);
    }
  };

  const handleSaveQuickPriceAndCounts = async (e: React.FormEvent) => {
    e.preventDefault();
    setIsSavingTicketChanges(true);
    try {
      const cleanPrice = Math.max(0, Number(quickPrice) || 0);
      const cleanAvail = Math.max(0, Math.round(Number(quickAvailQty) || 0));
      const cleanCap = Math.max(cleanAvail, Math.round(Number(quickCapacity) || cleanAvail));

      const synced = syncTicketCountsFromSeatBlocks(
        {
          ...activeTicket,
          price: cleanPrice,
          availableQuantity: cleanAvail,
          capacity: cleanCap,
          vatIncluded: quickVatIncluded,
          vatRate: Math.max(0, Number(quickVatRate) || 0),
        },
        Date.now(),
        { preserveManualCountsIfMismatch: true }
      );
      await onUpdateTicket(synced);
      onNotify(
        `Saved "${activeTicket.name}": Price $${cleanPrice}, Available Qty ${synced.availableQuantity}, Capacity ${synced.capacity}.`
      );
    } catch (err: any) {
      onNotify(`Failed to update ticket: ${err?.message || 'Unknown error'}`);
    } finally {
      setIsSavingTicketChanges(false);
    }
  };

  const handleToggleSeatingMode = (isAssigned: boolean) => {
    const updated = syncTicketCountsFromSeatBlocks({
      ...activeTicket,
      isAssignedSeating: isAssigned,
    });
    onUpdateTicket(updated);
    onNotify(
      isAssigned
        ? `"${activeTicket.name}" set to Reserved Seating (Automatic Seat Block Allocation).`
        : `"${activeTicket.name}" set to General Admission (Quantity-Only Allocation).`
    );
  };

  const handleToggleAllocationRule = (
    key: 'allowSplitAcrossBlocks' | 'preferExactBlockFit',
    value: boolean
  ) => {
    const currentRules = activeTicket.seatAllocationRules || {
      allowSplitAcrossBlocks: false,
      preferExactBlockFit: false,
    };
    const updated: TicketType = {
      ...activeTicket,
      seatAllocationRules: {
        ...currentRules,
        [key]: value,
      },
    };
    onUpdateTicket(updated);
    onNotify(`Allocation rule updated for "${activeTicket.name}".`);
  };

  const handleReleaseExpiredHoldsNow = () => {
    if (!Array.isArray(activeTicket.seatBlocks) || activeTicket.seatBlocks.length === 0) return;
    const { blocks, releasedCount } = releaseExpiredSeatHoldsInBlocks(activeTicket.seatBlocks);
    if (releasedCount === 0) {
      onNotify('No expired seat holds found.');
      return;
    }
    commitSeatBlocksUpdate(
      blocks,
      `Released ${releasedCount} expired held seat(s) back to available inventory.`
    );
  };

  const handleGeneratePatternBlocks = (mode: 'append' | 'replace_unsold') => {
    const generated = buildSeatBlocksFromPattern({
      ticketId: activeTicket.id,
      pattern: patternString,
      grandstand: patternGrandstand || activeTicket.section || activeTicket.name,
      section: patternSection || activeTicket.section || 'Main Section',
      row: patternRow,
      startSeatNumber: Math.max(1, Number(patternStartSeat) || 1),
      gapBetweenBlocks: Math.max(0, Number(patternGap) || 0),
    });

    if (generated.length === 0) {
      onNotify('Enter a valid group size pattern such as "2 + 2 + 4 + 2" or "4 + 2 + 2".');
      return;
    }

    if (mode === 'append') {
      const existing = sortedBlocks;
      const offset = existing.length;
      const renamedGenerated = generated.map((b, idx) => {
        const blockName = indexToBlockLabel(offset + idx);
        return {
          ...b,
          name: blockName,
          displayOrder: offset + idx + 1,
          seats: b.seats.map((s) => ({
            ...s,
            blockName,
          })),
        };
      });
      commitSeatBlocksUpdate(
        [...existing, ...renamedGenerated],
        `Appended ${generated.length} seat block(s) with pattern "${patternString}".`,
        true
      );
    } else {
      // Preserve any block that has sold or active held seats
      const protectedBlocks = sortedBlocks.filter((b) =>
        b.seats.some((s) => s.status === 'sold' || s.status === 'held')
      );
      const offset = protectedBlocks.length;
      const renamedGenerated = generated.map((b, idx) => {
        const blockName = indexToBlockLabel(offset + idx);
        return {
          ...b,
          name: blockName,
          displayOrder: offset + idx + 1,
          seats: b.seats.map((s) => ({
            ...s,
            blockName,
          })),
        };
      });
      const msg =
        protectedBlocks.length > 0
          ? `Replaced unsold blocks with pattern "${patternString}" (${protectedBlocks.length} block(s) with sold/held seats preserved).`
          : `Configured seat blocks with pattern "${patternString}".`;
      commitSeatBlocksUpdate([...protectedBlocks, ...renamedGenerated], msg, true);
    }
  };

  const handleAddCustomBlock = (e: React.FormEvent) => {
    e.preventDefault();
    const seatNumbers = parseSeatNumbersInput(newBlockSeatsInput);
    if (seatNumbers.length === 0) {
      onNotify('Enter at least one seat number (e.g. "1, 2" or "10-13").');
      return;
    }
    const blockLabel = (newBlockName || indexToBlockLabel(sortedBlocks.length)).trim();
    const created = createSeatBlockFromSeatNumbers({
      ticketId: activeTicket.id,
      blockName: blockLabel,
      grandstand: (newBlockGrandstand || activeTicket.section || activeTicket.name).trim(),
      section: (newBlockSection || activeTicket.section || 'Main Section').trim(),
      row: newBlockRow.trim() || undefined,
      seatNumbers,
      displayOrder: sortedBlocks.length + 1,
    });

    const nextBlocks = [...sortedBlocks, created];
    commitSeatBlocksUpdate(
      nextBlocks,
      `Created "${blockLabel}" with ${seatNumbers.length} seat(s): ${seatNumbers.join(', ')}.`,
      true
    );
    setNewBlockName(indexToBlockLabel(nextBlocks.length));
  };

  const handleMoveBlock = (blockId: string, direction: 'up' | 'down') => {
    const idx = sortedBlocks.findIndex((b) => b.id === blockId);
    if (idx === -1) return;
    const targetIdx = direction === 'up' ? idx - 1 : idx + 1;
    if (targetIdx < 0 || targetIdx >= sortedBlocks.length) return;

    const copy = [...sortedBlocks];
    const [moved] = copy.splice(idx, 1);
    copy.splice(targetIdx, 0, moved);
    commitSeatBlocksUpdate(copy, `Reordered "${moved.name}" priority.`);
  };

  const handleDeleteBlock = (block: SeatBlock) => {
    const lockedSeats = block.seats.filter((s) => s.status === 'sold' || s.status === 'held');
    if (lockedSeats.length > 0) {
      onNotify(
        `Cannot delete "${block.name}" because ${lockedSeats.length} seat(s) are currently sold or held in checkout.`
      );
      return;
    }
    const nextBlocks = sortedBlocks.filter((b) => b.id !== block.id);
    commitSeatBlocksUpdate(nextBlocks, `Removed "${block.name}".`);
  };

  const startEditingBlock = (block: SeatBlock) => {
    setEditingBlockId(block.id);
    setEditBlockName(block.name);
    setEditBlockGrandstand(block.grandstand);
    setEditBlockSection(block.section);
    setEditBlockRow(block.row || '');
    const editableSeats = block.seats
      .filter((s) => s.status !== 'sold' && s.status !== 'held')
      .map((s) => s.seatNumber);
    setEditBlockSeatsString(editableSeats.join(', '));
  };

  const handleSaveBlockMetadata = (blockId: string) => {
    const parsedSeatNumbers = parseSeatNumbersInput(editBlockSeatsString);
    const nextBlocks = sortedBlocks.map((b) => {
      if (b.id !== blockId) return b;
      const nextName = editBlockName.trim() || b.name;
      const nextGs = editBlockGrandstand.trim() || b.grandstand;
      const nextSec = editBlockSection.trim() || b.section;
      const nextRow = editBlockRow.trim() || undefined;

      const lockedSeats = b.seats.filter((s) => s.status === 'sold' || s.status === 'held');
      const lockedNumbers = new Set(lockedSeats.map((s) => s.seatNumber.toLowerCase()));
      const existingUnsignedByNum = new Map(
        b.seats
          .filter((s) => s.status !== 'sold' && s.status !== 'held')
          .map((s) => [s.seatNumber.toLowerCase(), s])
      );

      const desiredUnlockedNums =
        parsedSeatNumbers.length > 0
          ? parsedSeatNumbers.filter((n) => !lockedNumbers.has(n.toLowerCase()))
          : b.seats
              .filter((s) => s.status !== 'sold' && s.status !== 'held')
              .map((s) => s.seatNumber);

      const rebuiltUnlockedSeats: SeatInventoryItem[] = desiredUnlockedNums.map((seatNum, idx) => {
        const prev = existingUnsignedByNum.get(seatNum.toLowerCase());
        const parsedNum = /^\d+$/.test(seatNum) ? parseInt(seatNum, 10) : undefined;
        return {
          id: prev?.id || `${b.id}-s${Date.now()}-${idx}-${seatNum.replace(/[^a-zA-Z0-9_-]/g, '')}`,
          blockId: b.id,
          blockName: nextName,
          grandstand: nextGs,
          section: nextSec,
          row: nextRow,
          seatNumber: seatNum,
          numericSeat: parsedNum,
          sequenceIndex: idx,
          status: prev?.status === 'disabled' ? 'disabled' : 'available',
        };
      });

      const combinedSeats = [
        ...lockedSeats.map((s) => ({
          ...s,
          blockName: nextName,
          grandstand: nextGs,
          section: nextSec,
          row: nextRow,
        })),
        ...rebuiltUnlockedSeats,
      ].map((s, idx) => ({
        ...s,
        sequenceIndex: idx,
      }));

      return {
        ...b,
        name: nextName,
        grandstand: nextGs,
        section: nextSec,
        row: nextRow,
        seats: combinedSeats,
      };
    });
    setEditingBlockId(null);
    commitSeatBlocksUpdate(nextBlocks, 'Updated seat block details and seat numbers.');
  };

  const handleSaveSingleSeatNumber = (blockId: string, seat: SeatInventoryItem) => {
    const cleanNum = editingSeatNumberValue.trim();
    if (!cleanNum) {
      setEditingSeatId(null);
      return;
    }
    const parsedNum = /^\d+$/.test(cleanNum) ? parseInt(cleanNum, 10) : undefined;
    const nextBlocks = sortedBlocks.map((b) => {
      if (b.id !== blockId) return b;
      return {
        ...b,
        seats: b.seats.map((s) =>
          s.id === seat.id
            ? {
                ...s,
                seatNumber: cleanNum,
                numericSeat: parsedNum,
              }
            : s
        ),
      };
    });
    setEditingSeatId(null);
    commitSeatBlocksUpdate(nextBlocks, `Updated seat number to Seat ${cleanNum}.`);
  };

  const handleToggleSeatDisable = (blockId: string, seat: SeatInventoryItem) => {
    if (seat.status === 'sold' || seat.status === 'held') {
      onNotify(
        `Seat ${seat.seatNumber} is ${seat.status.toUpperCase()} (${seat.orderNumber || seat.reservationReference || 'active booking'}) and is protected from modification.`
      );
      return;
    }
    const nextStatus: SeatInventoryItem['status'] =
      seat.status === 'disabled' ? 'available' : 'disabled';
    const nextBlocks = sortedBlocks.map((b) => {
      if (b.id !== blockId) return b;
      return {
        ...b,
        seats: b.seats.map((s) => (s.id === seat.id ? { ...s, status: nextStatus } : s)),
      };
    });
    commitSeatBlocksUpdate(
      nextBlocks,
      `Seat ${seat.seatNumber} is now ${nextStatus.toUpperCase()}.`
    );
  };

  const handleRemoveSingleSeat = (blockId: string, seat: SeatInventoryItem) => {
    if (seat.status === 'sold' || seat.status === 'held') {
      onNotify(
        `Cannot remove Seat ${seat.seatNumber} because it is ${seat.status.toUpperCase()} (${seat.orderNumber || seat.reservationReference || 'active booking'}).`
      );
      return;
    }
    const nextBlocks = sortedBlocks
      .map((b) => {
        if (b.id !== blockId) return b;
        return {
          ...b,
          seats: b.seats.filter((s) => s.id !== seat.id).map((s, idx) => ({
            ...s,
            sequenceIndex: idx,
          })),
        };
      })
      .filter((b) => b.seats.length > 0);

    commitSeatBlocksUpdate(nextBlocks, `Removed Seat ${seat.seatNumber}.`);
  };

  const handleAddSeatsToExistingBlock = (block: SeatBlock) => {
    const raw = (addSeatInputs[block.id] || '').trim();
    const newSeatNums = parseSeatNumbersInput(raw);
    if (newSeatNums.length === 0) {
      onNotify('Enter seat number(s) to add (e.g. "17, 18" or "20-23").');
      return;
    }
    const existingNums = new Set(block.seats.map((s) => s.seatNumber.toLowerCase()));
    const uniqueNums = newSeatNums.filter((n) => !existingNums.has(n.toLowerCase()));
    if (uniqueNums.length === 0) {
      onNotify('Those seat numbers already exist in this block.');
      return;
    }

    const baseSeq = block.seats.length;
    const additionalSeats: SeatInventoryItem[] = uniqueNums.map((seatNum, idx) => {
      const parsedNum = /^\d+$/.test(seatNum) ? parseInt(seatNum, 10) : undefined;
      return {
        id: `${block.id}-s${Date.now()}-${idx}-${String(seatNum).replace(/[^a-zA-Z0-9_-]/g, '')}`,
        blockId: block.id,
        blockName: block.name,
        grandstand: block.grandstand,
        section: block.section,
        row: block.row,
        seatNumber: seatNum,
        numericSeat: parsedNum,
        sequenceIndex: baseSeq + idx,
        status: 'available',
      };
    });

    const nextBlocks = sortedBlocks.map((b) => {
      if (b.id !== block.id) return b;
      return {
        ...b,
        seats: [...b.seats, ...additionalSeats],
      };
    });

    setAddSeatInputs((prev) => ({ ...prev, [block.id]: '' }));
    commitSeatBlocksUpdate(
      nextBlocks,
      `Added ${uniqueNums.length} seat(s) (${uniqueNums.join(', ')}) to "${block.name}".`
    );
  };

  // All booked/held seats across this ticket for quick order reference table
  const allocatedSeatRecords = useMemo(() => {
    const records: Array<{
      blockName: string;
      seat: SeatInventoryItem;
      matchedOrder?: Order;
    }> = [];
    for (const block of sortedBlocks) {
      for (const seat of block.seats) {
        if (seat.status === 'sold' || seat.status === 'held') {
          const matchedOrder = orders.find(
            (o) =>
              (seat.orderId && o.id === seat.orderId) ||
              (seat.orderNumber && o.orderNumber === seat.orderNumber)
          );
          records.push({
            blockName: block.name,
            seat,
            matchedOrder,
          });
        }
      }
    }
    return records;
  }, [sortedBlocks, orders]);

  return (
    <div className="space-y-6">
      {/* 1. Top Selector Bar: Event -> Ticket Category -> Seating Mode */}
      <div className="bg-white border border-[#E2E8F0] rounded-xl p-5 shadow-2xs space-y-4">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4 border-b border-[#E2E8F0] pb-4">
          <div>
            <div className="text-[10px] font-bold text-[#123B67] uppercase tracking-wider">
              ADMIN PANEL → EVENTS → TICKETS → SEAT INVENTORY MANAGEMENT
            </div>
            <h3 className="font-sports font-black text-2xl text-[#0B1F3A] uppercase tracking-wide mt-0.5">
              Dynamic Seat Block & Automatic Allocation Engine
            </h3>
            <p className="text-xs text-[#64748B] mt-0.5">
              Configure seat blocks (e.g. 2 + 2 + 4 + 2), individual seat identities, and contiguous automatic allocation rules. Customers never manually pick seat numbers.
            </p>
          </div>

        <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={handleReleaseExpiredHoldsNow}
              className="px-3 py-2 bg-[#F5F7FA] hover:bg-[#E2E8F0] border border-[#CBD5E1] text-[#0B1F3A] rounded-lg text-xs font-semibold flex items-center gap-1.5 cursor-pointer"
            >
              <RefreshCw className="w-3.5 h-3.5 text-[#123B67]" />
              <span>Purge Expired Seat Holds</span>
            </button>
            <button
              type="button"
              disabled={isSavingTicketChanges}
              onClick={() =>
                commitSeatBlocksUpdate(
                  sortedBlocks,
                  `Saved all seat blocks & inventory for "${activeTicket.name}".`
                )
              }
              className="px-4 py-2 bg-[#15803D] hover:bg-[#166534] text-white rounded-lg text-xs font-bold uppercase tracking-wider cursor-pointer shadow-2xs disabled:opacity-50"
            >
              {isSavingTicketChanges ? 'Saving...' : 'Save & Sync Inventory'}
            </button>
          </div>
        </div>

        {/* Direct Quick Edit Bar for Price, Ticket Count (Available Qty) & Total Capacity */}
        <form
          onSubmit={handleSaveQuickPriceAndCounts}
          className="p-3.5 bg-[#F8FAFC] border border-[#CBD5E1] rounded-xl space-y-2.5"
        >
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="text-[11px] font-bold text-[#0B1F3A] uppercase tracking-wider">
              Quick Edit Ticket Price, Ticket Count & Capacity — "{activeTicket.name}" ({activeTicket.raceDay})
            </span>
            <span className="text-[11px] text-[#64748B]">
              {activeTicket.isAssignedSeating
                ? 'Editing Available Qty automatically adjusts seat blocks to match'
                : 'General Admission quantity-based inventory'}
            </span>
          </div>
          <div className="grid grid-cols-2 sm:grid-cols-6 gap-3 items-end text-xs">
            <div>
              <label className="block text-[10px] font-bold text-[#64748B] uppercase mb-1">
                Ticket Price ($)
              </label>
              <input
                type="number"
                min={0}
                step="0.01"
                value={quickPrice}
                onChange={(e) => setQuickPrice(Number(e.target.value))}
                className="w-full px-3 py-1.5 bg-white border border-[#CBD5E1] rounded-lg font-mono font-bold text-[#0B1F3A]"
              />
            </div>
            <div>
              <label className="block text-[10px] font-bold text-[#64748B] uppercase mb-1">
                Ticket Count (Available)
              </label>
              <input
                type="number"
                min={0}
                value={quickAvailQty}
                onChange={(e) => {
                  const val = Math.max(0, Number(e.target.value) || 0);
                  setQuickAvailQty(val);
                  if (val > quickCapacity) setQuickCapacity(val);
                }}
                className="w-full px-3 py-1.5 bg-white border border-[#CBD5E1] rounded-lg font-mono font-bold text-[#15803D]"
              />
            </div>
            <div>
              <label className="block text-[10px] font-bold text-[#64748B] uppercase mb-1">
                Total Capacity
              </label>
              <input
                type="number"
                min={0}
                value={quickCapacity}
                onChange={(e) => setQuickCapacity(Math.max(0, Number(e.target.value) || 0))}
                className="w-full px-3 py-1.5 bg-white border border-[#CBD5E1] rounded-lg font-mono font-bold text-[#0B1F3A]"
              />
            </div>
            <div>
              <label className="block text-[10px] font-bold text-[#64748B] uppercase mb-1">
                VAT Mode
              </label>
              <select
                value={quickVatIncluded ? 'included' : 'excluded'}
                onChange={(e) => setQuickVatIncluded(e.target.value === 'included')}
                className="w-full px-2.5 py-1.5 bg-white border border-[#CBD5E1] rounded-lg text-xs font-semibold text-[#0B1F3A] cursor-pointer"
              >
                <option value="included">VAT Included</option>
                <option value="excluded">+ VAT Excluded</option>
              </select>
            </div>
            <div>
              <label className="block text-[10px] font-bold text-[#64748B] uppercase mb-1">
                VAT Rate (%)
              </label>
              <input
                type="number"
                min={0}
                step="0.1"
                value={quickVatRate}
                onChange={(e) => setQuickVatRate(Number(e.target.value))}
                className="w-full px-3 py-1.5 bg-white border border-[#CBD5E1] rounded-lg font-mono text-[#0B1F3A]"
              />
            </div>
            <div>
              <button
                type="submit"
                disabled={isSavingTicketChanges}
                className="w-full py-1.5 px-3 bg-[#123B67] hover:bg-[#1D5288] text-white rounded-lg text-xs font-bold uppercase tracking-wider cursor-pointer shadow-2xs disabled:opacity-50"
              >
                {isSavingTicketChanges ? 'Saving...' : 'Update Price & Count'}
              </button>
            </div>
          </div>
        </form>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
          <div>
            <label className="block text-[10px] font-bold text-[#64748B] uppercase tracking-wider mb-1">
              1. Filter by Event
            </label>
            <select
              value={selectedEventId}
              onChange={(e) => {
                const nextEvtId = e.target.value;
                onSelectEventId(nextEvtId);
                const firstMatch =
                  nextEvtId === 'all'
                    ? tickets[0]
                    : tickets.find((t) => t.eventId === nextEvtId);
                if (firstMatch) {
                  onSelectTicketId(firstMatch.id);
                }
              }}
              className="w-full px-3 py-2 bg-[#F5F7FA] border border-[#E2E8F0] rounded-lg text-xs font-semibold text-[#0B1F3A] focus:border-[#123B67] focus:outline-none cursor-pointer"
            >
              <option value="all">All Events ({events.length})</option>
              {events.map((evt) => (
                <option key={evt.id} value={evt.id}>
                  {evt.name}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="block text-[10px] font-bold text-[#64748B] uppercase tracking-wider mb-1">
              2. Select Ticket Category
            </label>
            <select
              value={activeTicket.id}
              onChange={(e) => onSelectTicketId(e.target.value)}
              className="w-full px-3 py-2 bg-[#F5F7FA] border border-[#E2E8F0] rounded-lg text-xs font-semibold text-[#0B1F3A] focus:border-[#123B67] focus:outline-none cursor-pointer"
            >
              {eventFilteredTickets.map((t) => {
                const evt = events.find((e) => e.id === t.eventId);
                const summary = computeTicketSeatSummary(t);
                return (
                  <option key={t.id} value={t.id}>
                    {t.name} ({t.raceDay}) — {summary.groupBreakdownLabel} [{evt?.name || 'Event'}]
                  </option>
                );
              })}
            </select>
          </div>

          <div>
            <label className="block text-[10px] font-bold text-[#64748B] uppercase tracking-wider mb-1">
              3. Ticket Allocation Mode
            </label>
            <div className="grid grid-cols-2 gap-1.5 bg-[#F5F7FA] p-1 rounded-lg border border-[#E2E8F0]">
              <button
                type="button"
                onClick={() => handleToggleSeatingMode(true)}
                className={`py-1.5 px-2.5 rounded text-[11px] font-bold uppercase transition-colors cursor-pointer ${
                  activeTicket.isAssignedSeating
                    ? 'bg-[#0B1F3A] text-white shadow-2xs'
                    : 'text-[#64748B] hover:text-[#0B1F3A]'
                }`}
              >
                Reserved Seat Blocks
              </button>
              <button
                type="button"
                onClick={() => handleToggleSeatingMode(false)}
                className={`py-1.5 px-2.5 rounded text-[11px] font-bold uppercase transition-colors cursor-pointer ${
                  !activeTicket.isAssignedSeating
                    ? 'bg-[#123B67] text-white shadow-2xs'
                    : 'text-[#64748B] hover:text-[#0B1F3A]'
                }`}
              >
                General Admission
              </button>
            </div>
          </div>
        </div>
      </div>

      {/* 2. Admin Seat Inventory Dashboard KPIs */}
      {seatSummary && (
        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3">
          <div className="bg-white border border-[#E2E8F0] rounded-xl p-4 shadow-2xs">
            <span className="text-[10px] font-bold text-[#64748B] uppercase tracking-wider block">
              Total Seats
            </span>
            <div className="font-mono font-black text-2xl text-[#0B1F3A] mt-1 tabular-nums">
              {seatSummary.totalSeats}
            </div>
            <span className="text-[10px] text-[#64748B]">
              {activeEvent?.name || activeTicket.section}
            </span>
          </div>

          <div className="bg-white border border-emerald-200 rounded-xl p-4 shadow-2xs">
            <span className="text-[10px] font-bold text-[#15803D] uppercase tracking-wider block">
              Available Seats
            </span>
            <div className="font-mono font-black text-2xl text-[#15803D] mt-1 tabular-nums">
              {seatSummary.availableSeats}
            </div>
            <span className="text-[10px] text-[#64748B]">
              Max together: <strong>{seatSummary.maxTogetherQuantity}</strong>
            </span>
          </div>

          <div className="bg-white border border-amber-200 rounded-xl p-4 shadow-2xs">
            <span className="text-[10px] font-bold text-[#B45309] uppercase tracking-wider block">
              Held (10m Checkout)
            </span>
            <div className="font-mono font-black text-2xl text-[#B45309] mt-1 tabular-nums">
              {seatSummary.heldSeats}
            </div>
            <span className="text-[10px] text-[#64748B]">Auto-releases on expiry</span>
          </div>

          <div className="bg-white border border-blue-200 rounded-xl p-4 shadow-2xs">
            <span className="text-[10px] font-bold text-[#123B67] uppercase tracking-wider block">
              Sold Seats
            </span>
            <div className="font-mono font-black text-2xl text-[#123B67] mt-1 tabular-nums">
              {seatSummary.soldSeats}
            </div>
            <span className="text-[10px] text-[#64748B]">Protected by lock</span>
          </div>

          <div className="bg-white border border-slate-200 rounded-xl p-4 shadow-2xs">
            <span className="text-[10px] font-bold text-[#64748B] uppercase tracking-wider block">
              Disabled Seats
            </span>
            <div className="font-mono font-black text-2xl text-[#475569] mt-1 tabular-nums">
              {seatSummary.disabledSeats}
            </div>
            <span className="text-[10px] text-[#64748B]">Admin-held / blocked</span>
          </div>

          <div className="bg-[#0B1F3A] text-white rounded-xl p-4 shadow-2xs">
            <span className="text-[10px] font-bold text-sky-300 uppercase tracking-wider block">
              Group Availability
            </span>
            <div
              className="font-mono font-black text-lg text-white mt-1 truncate"
              title={seatSummary.groupBreakdownLabel}
            >
              {seatSummary.groupBreakdownLabel}
            </div>
            <span className="text-[10px] text-slate-300 block mt-0.5">
              Contiguous block pattern
            </span>
          </div>
        </div>
      )}

      {/* 3. Section-Wise Availability & Live Allocation Rules */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        {/* Allocation Rules & Live Simulator */}
        <div className="lg:col-span-5 bg-white border border-[#E2E8F0] rounded-xl p-5 shadow-2xs space-y-4">
          <div className="flex items-center gap-2 border-b border-[#E2E8F0] pb-3">
            <SlidersHorizontal className="w-4 h-4 text-[#123B67]" />
            <h4 className="font-sports font-bold text-lg text-[#0B1F3A] uppercase">
              Allocation Rules & Live Simulator
            </h4>
          </div>

          <div className="space-y-3 text-xs">
            <label className="flex items-start justify-between gap-3 p-3 rounded-lg bg-[#F8FAFC] border border-[#E2E8F0] cursor-pointer">
              <div>
                <div className="font-bold text-[#0B1F3A]">
                  Allow Splitting Across Separate Blocks
                </div>
                <p className="text-[11px] text-[#64748B] mt-0.5">
                  When OFF (recommended), a request for 3 tickets against <code className="font-mono">2 + 2</code> blocks is rejected so groups are never split across disconnected blocks.
                </p>
              </div>
              <input
                type="checkbox"
                checked={activeTicket.seatAllocationRules?.allowSplitAcrossBlocks === true}
                onChange={(e) =>
                  handleToggleAllocationRule('allowSplitAcrossBlocks', e.target.checked)
                }
                className="mt-1 w-4 h-4 accent-[#123B67] cursor-pointer"
              />
            </label>

            <label className="flex items-start justify-between gap-3 p-3 rounded-lg bg-[#F8FAFC] border border-[#E2E8F0] cursor-pointer">
              <div>
                <div className="font-bold text-[#0B1F3A]">
                  Prefer Exact Block Size Match First
                </div>
                <p className="text-[11px] text-[#64748B] mt-0.5">
                  When OFF, blocks are allocated strictly in Block priority order (e.g. 2 tickets from <code className="font-mono">4 + 2 + 2</code> allocates from the 4-seat Block A first, leaving 2 + 2 + 2). When ON, an exact 2-seat block is used first.
                </p>
              </div>
              <input
                type="checkbox"
                checked={activeTicket.seatAllocationRules?.preferExactBlockFit === true}
                onChange={(e) =>
                  handleToggleAllocationRule('preferExactBlockFit', e.target.checked)
                }
                className="mt-1 w-4 h-4 accent-[#123B67] cursor-pointer"
              />
            </label>
          </div>

          {/* Live Allocation Simulator */}
          <div className="pt-2 border-t border-[#E2E8F0] space-y-2.5">
            <div className="flex items-center justify-between">
              <span className="text-[10px] font-bold uppercase tracking-wider text-[#123B67]">
                Test Automatic Allocation Preview
              </span>
              <div className="flex items-center gap-1.5">
                <span className="text-xs text-[#64748B]">Customer requests:</span>
                <select
                  value={simQuantity}
                  onChange={(e) => setSimQuantity(Number(e.target.value))}
                  className="px-2 py-1 bg-[#F5F7FA] border border-[#E2E8F0] rounded text-xs font-mono font-bold text-[#0B1F3A]"
                >
                  {[1, 2, 3, 4, 5, 6, 7, 8].map((n) => (
                    <option key={n} value={n}>
                      {n} {n === 1 ? 'ticket' : 'tickets'}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            {simulationPreview && (
              <div
                className={`p-3.5 rounded-lg border text-xs space-y-1.5 ${
                  simulationPreview.alloc.canAllocate
                    ? 'bg-emerald-50/70 border-emerald-200 text-[#0B1F3A]'
                    : 'bg-amber-50 border-amber-200 text-amber-900'
                }`}
              >
                <div className="flex items-center justify-between font-bold">
                  <span>
                    {simulationPreview.alloc.canAllocate
                      ? '✓ Valid Automatic Allocation Found'
                      : '✕ Cannot Allocate Requested Quantity Together'}
                  </span>
                  <span className="font-mono text-[11px]">
                    {simulationPreview.alloc.isSeatedTogether ? 'Seated Together' : 'Split'}
                  </span>
                </div>
                {simulationPreview.alloc.canAllocate ? (
                  <>
                    <p className="text-[11px] text-[#15803D] font-mono">
                      Admin Preview (Allocated Seats):{' '}
                      {simulationPreview.alloc.allocatedSeats.length > 0
                        ? simulationPreview.alloc.allocatedSeats
                            .map((s) => `${s.blockName} Seat ${s.seatNumber}`)
                            .join(', ')
                        : `${simQuantity} General Admission pass(es)`}
                    </p>
                    <p className="text-[11px] text-[#475569]">
                      Customer Storefront Message:{' '}
                      <strong className="text-[#0B1F3A]">
                        "{simulationPreview.customerMsg.headline}"
                      </strong>
                    </p>
                  </>
                ) : (
                  <p className="text-[11px]">{simulationPreview.alloc.reason}</p>
                )}
              </div>
            )}
          </div>
        </div>

        {/* Quick Group Pattern Builder */}
        <div className="lg:col-span-7 bg-white border border-[#E2E8F0] rounded-xl p-5 shadow-2xs space-y-4">
          <div className="flex items-center justify-between border-b border-[#E2E8F0] pb-3">
            <div className="flex items-center gap-2">
              <Sparkles className="w-4 h-4 text-[#123B67]" />
              <div>
                <h4 className="font-sports font-bold text-lg text-[#0B1F3A] uppercase">
                  Quick Seat Group Combination Builder
                </h4>
                <p className="text-[11px] text-[#64748B]">
                  Generate any combination of contiguous seat blocks (e.g. 2 + 2 + 4 + 2, 4 + 2 + 2, 6 + 3 + 2)
                </p>
              </div>
            </div>
          </div>

          {/* Preset pills */}
          <div>
            <span className="text-[10px] font-bold text-[#64748B] uppercase tracking-wider block mb-1.5">
              Quick Group Presets:
            </span>
            <div className="flex flex-wrap gap-1.5">
              {PRESET_GROUP_COMBINATIONS.map((preset) => (
                <button
                  key={preset}
                  type="button"
                  onClick={() => setPatternString(preset)}
                  className={`px-2.5 py-1 rounded text-xs font-mono font-bold transition-colors cursor-pointer ${
                    patternString.trim() === preset
                      ? 'bg-[#0B1F3A] text-white'
                      : 'bg-[#F5F7FA] border border-[#E2E8F0] text-[#0B1F3A] hover:bg-[#E2E8F0]'
                  }`}
                >
                  {preset}
                </button>
              ))}
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 text-xs">
            <div className="sm:col-span-2">
              <label className="block text-[10px] font-bold text-[#64748B] uppercase mb-1">
                Group Size Combination Pattern (e.g. 2 + 2 + 4 + 2)
              </label>
              <input
                type="text"
                value={patternString}
                onChange={(e) => setPatternString(e.target.value)}
                placeholder="2 + 2 + 4 + 2"
                className="w-full px-3 py-2 bg-[#F5F7FA] border border-[#E2E8F0] rounded-lg font-mono font-bold text-[#0B1F3A]"
              />
            </div>

            <div>
              <label className="block text-[10px] font-bold text-[#64748B] uppercase mb-1">
                Grandstand / Seating Area
              </label>
              <input
                type="text"
                value={patternGrandstand}
                onChange={(e) => setPatternGrandstand(e.target.value)}
                placeholder="North Grandstand"
                className="w-full px-3 py-2 bg-[#F5F7FA] border border-[#E2E8F0] rounded-lg text-[#0B1F3A]"
              />
            </div>

            <div>
              <label className="block text-[10px] font-bold text-[#64748B] uppercase mb-1">
                Section
              </label>
              <input
                type="text"
                value={patternSection}
                onChange={(e) => setPatternSection(e.target.value)}
                placeholder="Section N1"
                className="w-full px-3 py-2 bg-[#F5F7FA] border border-[#E2E8F0] rounded-lg text-[#0B1F3A]"
              />
            </div>

            <div>
              <label className="block text-[10px] font-bold text-[#64748B] uppercase mb-1">
                Row Label
              </label>
              <input
                type="text"
                value={patternRow}
                onChange={(e) => setPatternRow(e.target.value)}
                placeholder="Row A"
                className="w-full px-3 py-2 bg-[#F5F7FA] border border-[#E2E8F0] rounded-lg text-[#0B1F3A]"
              />
            </div>

            <div className="grid grid-cols-2 gap-2">
              <div>
                <label className="block text-[10px] font-bold text-[#64748B] uppercase mb-1">
                  Start Seat #
                </label>
                <input
                  type="number"
                  min={1}
                  value={patternStartSeat}
                  onChange={(e) => setPatternStartSeat(Number(e.target.value) || 1)}
                  className="w-full px-2.5 py-2 bg-[#F5F7FA] border border-[#E2E8F0] rounded-lg font-mono text-[#0B1F3A]"
                />
              </div>
              <div>
                <label className="block text-[10px] font-bold text-[#64748B] uppercase mb-1">
                  Seat Gap
                </label>
                <input
                  type="number"
                  min={0}
                  value={patternGap}
                  onChange={(e) => setPatternGap(Number(e.target.value) || 0)}
                  title="Number gap between blocks (e.g. Gap 2 creates Block A: 1,2 and Block B: 5,6)"
                  className="w-full px-2.5 py-2 bg-[#F5F7FA] border border-[#E2E8F0] rounded-lg font-mono text-[#0B1F3A]"
                />
              </div>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2.5 pt-1">
            <button
              type="button"
              onClick={() => handleGeneratePatternBlocks('replace_unsold')}
              className="px-4 py-2 bg-[#0B1F3A] hover:bg-[#123B67] text-white rounded-lg text-xs font-bold uppercase tracking-wider cursor-pointer shadow-2xs"
            >
              Apply Pattern to Ticket Inventory
            </button>
            <button
              type="button"
              onClick={() => handleGeneratePatternBlocks('append')}
              className="px-4 py-2 bg-[#F5F7FA] hover:bg-[#E2E8F0] border border-[#CBD5E1] text-[#0B1F3A] rounded-lg text-xs font-bold uppercase tracking-wider cursor-pointer"
            >
              + Append Pattern Blocks
            </button>
          </div>
        </div>
      </div>

      {/* 4. Add Individual Custom Seat Block Form */}
      <div className="bg-white border border-[#E2E8F0] rounded-xl p-5 shadow-2xs space-y-3">
        <h4 className="font-sports font-bold text-lg text-[#0B1F3A] uppercase">
          Add Custom Seat Block (Individual Seat Numbers)
        </h4>
        <form onSubmit={handleAddCustomBlock} className="grid grid-cols-1 sm:grid-cols-6 gap-3 text-xs items-end">
          <div>
            <label className="block text-[10px] font-bold text-[#64748B] uppercase mb-1">
              Block Name
            </label>
            <input
              type="text"
              value={newBlockName}
              onChange={(e) => setNewBlockName(e.target.value)}
              placeholder="Block A"
              className="w-full px-3 py-2 bg-[#F5F7FA] border border-[#E2E8F0] rounded-lg font-semibold text-[#0B1F3A]"
            />
          </div>
          <div>
            <label className="block text-[10px] font-bold text-[#64748B] uppercase mb-1">
              Grandstand / Area
            </label>
            <input
              type="text"
              value={newBlockGrandstand}
              onChange={(e) => setNewBlockGrandstand(e.target.value)}
              placeholder="North Grandstand"
              className="w-full px-3 py-2 bg-[#F5F7FA] border border-[#E2E8F0] rounded-lg text-[#0B1F3A]"
            />
          </div>
          <div>
            <label className="block text-[10px] font-bold text-[#64748B] uppercase mb-1">
              Section
            </label>
            <input
              type="text"
              value={newBlockSection}
              onChange={(e) => setNewBlockSection(e.target.value)}
              placeholder="Section N1"
              className="w-full px-3 py-2 bg-[#F5F7FA] border border-[#E2E8F0] rounded-lg text-[#0B1F3A]"
            />
          </div>
          <div>
            <label className="block text-[10px] font-bold text-[#64748B] uppercase mb-1">
              Row (Optional)
            </label>
            <input
              type="text"
              value={newBlockRow}
              onChange={(e) => setNewBlockRow(e.target.value)}
              placeholder="Row A"
              className="w-full px-3 py-2 bg-[#F5F7FA] border border-[#E2E8F0] rounded-lg text-[#0B1F3A]"
            />
          </div>
          <div>
            <label className="block text-[10px] font-bold text-[#64748B] uppercase mb-1">
              Seat Numbers (e.g. 10, 11, 12, 13)
            </label>
            <input
              type="text"
              value={newBlockSeatsInput}
              onChange={(e) => setNewBlockSeatsInput(e.target.value)}
              placeholder="1, 2 or 10-13"
              className="w-full px-3 py-2 bg-[#F5F7FA] border border-[#E2E8F0] rounded-lg font-mono text-[#0B1F3A]"
            />
          </div>
          <div>
            <button
              type="submit"
              className="w-full py-2 px-4 bg-[#123B67] hover:bg-[#1D5288] text-white rounded-lg text-xs font-bold uppercase tracking-wider flex items-center justify-center gap-1.5 cursor-pointer shadow-2xs"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>Add Seat Block</span>
            </button>
          </div>
        </form>
      </div>

      {/* 5. Configured Seat Blocks & Individual Seat Controls */}
      <div className="bg-white border border-[#E2E8F0] rounded-xl p-5 shadow-2xs space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 border-b border-[#E2E8F0] pb-3">
          <div>
            <h4 className="font-sports font-bold text-xl text-[#0B1F3A] uppercase">
              Configured Seat Blocks ({sortedBlocks.length}) — Priority Order
            </h4>
            <p className="text-xs text-[#64748B]">
              Blocks are evaluated from top to bottom during automatic customer seat allocation. Click any available seat to disable/remove, or add seats to any block.
            </p>
          </div>
          {seatSummary && (
            <div className="px-3 py-1.5 bg-[#F5F7FA] border border-[#E2E8F0] rounded-lg text-xs font-mono font-bold text-[#0B1F3A]">
              Live Group Combination: {seatSummary.groupBreakdownLabel}
            </div>
          )}
        </div>

        {sortedBlocks.length === 0 ? (
          <div className="p-8 text-center bg-[#F8FAFC] border border-dashed border-[#CBD5E1] rounded-xl space-y-2">
            <p className="text-xs font-semibold text-[#0B1F3A]">
              No seat blocks configured for "{activeTicket.name}" yet.
            </p>
            <p className="text-xs text-[#64748B]">
              Use the Quick Seat Group Combination Builder above (e.g. <code className="font-mono">2 + 2 + 4 + 2</code>) or add custom blocks to activate automatic block-based seat allocation.
            </p>
          </div>
        ) : (
          <div className="space-y-4">
            {sortedBlocks.map((block, bIdx) => {
              const availCount = block.seats.filter((s) => s.status === 'available').length;
              const heldCount = block.seats.filter((s) => s.status === 'held').length;
              const soldCount = block.seats.filter((s) => s.status === 'sold').length;
              const disabledCount = block.seats.filter((s) => s.status === 'disabled').length;
              const hasLockedSeats = soldCount > 0 || heldCount > 0;
              const isEditingThis = editingBlockId === block.id;

              return (
                <div
                  key={block.id}
                  className="border border-[#E2E8F0] rounded-xl overflow-hidden bg-[#F8FAFC]"
                >
                  {/* Block Header */}
                  <div className="bg-white px-4 py-3 border-b border-[#E2E8F0] flex flex-wrap items-center justify-between gap-3">
                    {isEditingThis ? (
                      <div className="flex flex-wrap items-end gap-2 text-xs flex-1">
                        <div>
                          <label className="block text-[10px] font-bold text-[#64748B] uppercase mb-0.5">
                            Block Name
                          </label>
                          <input
                            type="text"
                            value={editBlockName}
                            onChange={(e) => setEditBlockName(e.target.value)}
                            placeholder="Block Name"
                            className="px-2.5 py-1 bg-[#F5F7FA] border border-[#CBD5E1] rounded font-bold text-[#0B1F3A] w-28"
                          />
                        </div>
                        <div>
                          <label className="block text-[10px] font-bold text-[#64748B] uppercase mb-0.5">
                            Grandstand
                          </label>
                          <input
                            type="text"
                            value={editBlockGrandstand}
                            onChange={(e) => setEditBlockGrandstand(e.target.value)}
                            placeholder="Grandstand"
                            className="px-2.5 py-1 bg-[#F5F7FA] border border-[#CBD5E1] rounded text-[#0B1F3A] w-36"
                          />
                        </div>
                        <div>
                          <label className="block text-[10px] font-bold text-[#64748B] uppercase mb-0.5">
                            Section
                          </label>
                          <input
                            type="text"
                            value={editBlockSection}
                            onChange={(e) => setEditBlockSection(e.target.value)}
                            placeholder="Section"
                            className="px-2.5 py-1 bg-[#F5F7FA] border border-[#CBD5E1] rounded text-[#0B1F3A] w-32"
                          />
                        </div>
                        <div>
                          <label className="block text-[10px] font-bold text-[#64748B] uppercase mb-0.5">
                            Row
                          </label>
                          <input
                            type="text"
                            value={editBlockRow}
                            onChange={(e) => setEditBlockRow(e.target.value)}
                            placeholder="Row"
                            className="px-2.5 py-1 bg-[#F5F7FA] border border-[#CBD5E1] rounded text-[#0B1F3A] w-20"
                          />
                        </div>
                        <div className="flex-1 min-w-[180px]">
                          <label className="block text-[10px] font-bold text-[#123B67] uppercase mb-0.5">
                            Seat Numbers (e.g. 1, 2, 3 or 10-15)
                          </label>
                          <input
                            type="text"
                            value={editBlockSeatsString}
                            onChange={(e) => setEditBlockSeatsString(e.target.value)}
                            placeholder="1, 2, 3, 4"
                            className="w-full px-2.5 py-1 bg-white border border-[#123B67] rounded font-mono font-bold text-[#0B1F3A]"
                          />
                        </div>
                        <button
                          type="button"
                          onClick={() => handleSaveBlockMetadata(block.id)}
                          className="px-3 py-1.5 bg-[#15803D] hover:bg-[#166534] text-white rounded font-bold cursor-pointer"
                        >
                          Save Block & Seats
                        </button>
                        <button
                          type="button"
                          onClick={() => setEditingBlockId(null)}
                          className="px-2.5 py-1.5 bg-slate-200 text-slate-700 rounded cursor-pointer"
                        >
                          Cancel
                        </button>
                      </div>
                    ) : (
                      <div className="flex flex-wrap items-center gap-2.5">
                        <span className="px-2 py-0.5 rounded bg-[#0B1F3A] text-white font-mono font-bold text-xs">
                          #{bIdx + 1} · {block.name}
                        </span>
                        <span className="text-xs font-bold text-[#0B1F3A]">
                          {block.grandstand}
                        </span>
                        <span className="text-slate-300">·</span>
                        <span className="text-xs text-[#475569]">{block.section}</span>
                        {block.row && (
                          <>
                            <span className="text-slate-300">·</span>
                            <span className="text-xs font-mono text-[#475569]">
                              {block.row.toLowerCase().startsWith('row')
                                ? block.row
                                : `Row ${block.row}`}
                            </span>
                          </>
                        )}
                        <span className="px-2 py-0.5 rounded bg-emerald-50 border border-emerald-200 text-[#15803D] font-mono text-[11px] font-bold">
                          {availCount} available / {block.seats.length} total
                        </span>
                        {heldCount > 0 && (
                          <span className="px-2 py-0.5 rounded bg-amber-50 border border-amber-200 text-[#B45309] font-mono text-[11px] font-bold">
                            {heldCount} held
                          </span>
                        )}
                        {soldCount > 0 && (
                          <span className="px-2 py-0.5 rounded bg-blue-50 border border-blue-200 text-[#123B67] font-mono text-[11px] font-bold">
                            {soldCount} sold
                          </span>
                        )}
                        {disabledCount > 0 && (
                          <span className="px-2 py-0.5 rounded bg-slate-100 border border-slate-300 text-slate-600 font-mono text-[11px] font-bold">
                            {disabledCount} disabled
                          </span>
                        )}
                      </div>
                    )}

                    {/* Block Actions: Move Up/Down, Edit, Delete */}
                    <div className="flex items-center gap-1.5">
                      <button
                        type="button"
                        disabled={bIdx === 0}
                        onClick={() => handleMoveBlock(block.id, 'up')}
                        title="Increase block allocation priority"
                        className="p-1.5 bg-[#F5F7FA] hover:bg-[#E2E8F0] text-[#0B1F3A] rounded disabled:opacity-35 cursor-pointer"
                      >
                        <ArrowUp className="w-3.5 h-3.5" />
                      </button>
                      <button
                        type="button"
                        disabled={bIdx === sortedBlocks.length - 1}
                        onClick={() => handleMoveBlock(block.id, 'down')}
                        title="Decrease block allocation priority"
                        className="p-1.5 bg-[#F5F7FA] hover:bg-[#E2E8F0] text-[#0B1F3A] rounded disabled:opacity-35 cursor-pointer"
                      >
                        <ArrowDown className="w-3.5 h-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => startEditingBlock(block)}
                        title="Edit block name / grandstand / section"
                        className="p-1.5 bg-[#F5F7FA] hover:bg-[#E2E8F0] text-[#123B67] rounded cursor-pointer"
                      >
                        <Edit2 className="w-3.5 h-3.5" />
                      </button>
                      <button
                        type="button"
                        disabled={hasLockedSeats}
                        onClick={() => handleDeleteBlock(block)}
                        title={
                          hasLockedSeats
                            ? 'Protected: Block contains sold or held seats'
                            : 'Delete seat block'
                        }
                        className="p-1.5 bg-red-50 hover:bg-red-100 text-red-600 rounded disabled:opacity-35 cursor-pointer"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>

                  {/* Individual Seats Grid */}
                  <div className="p-4 space-y-3">
                    <div className="flex flex-wrap gap-2">
                      {block.seats.map((seat) => {
                        const isSold = seat.status === 'sold';
                        const isHeld = seat.status === 'held';
                        const isDisabled = seat.status === 'disabled';
                        const matchedOrder = orders.find(
                          (o) =>
                            (seat.orderId && o.id === seat.orderId) ||
                            (seat.orderNumber && o.orderNumber === seat.orderNumber)
                        );

                        return (
                          <div
                            key={seat.id}
                            className={`rounded-lg border px-3 py-2 text-xs flex items-center gap-2.5 shadow-2xs ${
                              isSold
                                ? 'bg-blue-50/90 border-blue-200 text-[#0B1F3A]'
                                : isHeld
                                ? 'bg-amber-50 border-amber-300 text-amber-900'
                                : isDisabled
                                ? 'bg-slate-100 border-slate-300 text-slate-500'
                                : 'bg-white border-emerald-300 text-[#0B1F3A]'
                            }`}
                          >
                            <div>
                              <div className="flex items-center gap-1.5">
                                {editingSeatId === seat.id ? (
                                  <div className="flex items-center gap-1">
                                    <input
                                      type="text"
                                      value={editingSeatNumberValue}
                                      onChange={(e) => setEditingSeatNumberValue(e.target.value)}
                                      onKeyDown={(e) => {
                                        if (e.key === 'Enter') {
                                          e.preventDefault();
                                          handleSaveSingleSeatNumber(block.id, seat);
                                        }
                                      }}
                                      className="w-16 px-1.5 py-0.5 bg-white border border-[#123B67] rounded font-mono font-bold text-xs text-[#0B1F3A]"
                                    />
                                    <button
                                      type="button"
                                      onClick={() => handleSaveSingleSeatNumber(block.id, seat)}
                                      className="px-1.5 py-0.5 bg-[#15803D] text-white rounded text-[10px] font-bold cursor-pointer"
                                    >
                                      Save
                                    </button>
                                    <button
                                      type="button"
                                      onClick={() => setEditingSeatId(null)}
                                      className="px-1 py-0.5 bg-slate-200 text-slate-700 rounded text-[10px] cursor-pointer"
                                    >
                                      ✕
                                    </button>
                                  </div>
                                ) : (
                                  <span className="font-mono font-black text-sm">
                                    Seat {seat.seatNumber}
                                  </span>
                                )}
                                <span
                                  className={`px-1.5 py-0.5 rounded text-[9px] font-bold uppercase ${
                                    isSold
                                      ? 'bg-[#123B67] text-white'
                                      : isHeld
                                      ? 'bg-amber-600 text-white'
                                      : isDisabled
                                      ? 'bg-slate-300 text-slate-700'
                                      : 'bg-emerald-100 text-[#15803D]'
                                  }`}
                                >
                                  {seat.status}
                                </span>
                              </div>
                              <div className="text-[10px] text-[#64748B] font-mono">
                                ID: {seat.id.slice(-10)}
                                {seat.orderNumber ? ` · ${seat.orderNumber}` : ''}
                                {!seat.orderNumber && seat.reservationReference
                                  ? ` · Hold ${seat.reservationReference}`
                                  : ''}
                              </div>
                            </div>

                            {/* Seat Actions */}
                            {isSold || isHeld ? (
                              <div className="flex items-center gap-1 pl-1 border-l border-slate-200">
                                <span
                                  title="Protected: Associated with active hold or confirmed order"
                                  className="p-1 text-[#123B67]"
                                >
                                  <Lock className="w-3.5 h-3.5" />
                                </span>
                                {matchedOrder && (
                                  <button
                                    type="button"
                                    onClick={() => onInspectOrder(matchedOrder)}
                                    title={`View Order ${matchedOrder.orderNumber}`}
                                    className="px-1.5 py-0.5 bg-[#123B67] hover:bg-[#1D5288] text-white rounded text-[10px] font-semibold flex items-center gap-1 cursor-pointer"
                                  >
                                    <Eye className="w-3 h-3" />
                                    <span>Order</span>
                                  </button>
                                )}
                              </div>
                            ) : (
                              <div className="flex items-center gap-1 pl-1 border-l border-slate-200">
                                <button
                                  type="button"
                                  onClick={() => {
                                    setEditingSeatId(seat.id);
                                    setEditingSeatNumberValue(seat.seatNumber);
                                  }}
                                  title="Edit seat number"
                                  className="px-1.5 py-0.5 rounded text-[10px] font-semibold bg-[#F5F7FA] hover:bg-[#E2E8F0] text-[#123B67] cursor-pointer"
                                >
                                  Edit #
                                </button>
                                <button
                                  type="button"
                                  onClick={() => handleToggleSeatDisable(block.id, seat)}
                                  title={
                                    isDisabled
                                      ? 'Re-enable seat for automatic allocation'
                                      : 'Disable seat (hold back from customer allocation)'
                                  }
                                  className={`px-1.5 py-0.5 rounded text-[10px] font-semibold cursor-pointer ${
                                    isDisabled
                                      ? 'bg-emerald-600 text-white hover:bg-emerald-700'
                                      : 'bg-slate-100 hover:bg-slate-200 text-slate-700'
                                  }`}
                                >
                                  {isDisabled ? 'Enable' : 'Disable'}
                                </button>
                                <button
                                  type="button"
                                  onClick={() => handleRemoveSingleSeat(block.id, seat)}
                                  title="Remove unsold seat from block"
                                  className="p-1 text-slate-400 hover:text-red-600 cursor-pointer"
                                >
                                  <Trash2 className="w-3.5 h-3.5" />
                                </button>
                              </div>
                            )}
                          </div>
                        );
                      })}
                    </div>

                    {/* Add seats to this block inline */}
                    <div className="flex items-center gap-2 pt-2 border-t border-[#E2E8F0] max-w-md">
                      <input
                        type="text"
                        value={addSeatInputs[block.id] || ''}
                        onChange={(e) =>
                          setAddSeatInputs((prev) => ({
                            ...prev,
                            [block.id]: e.target.value,
                          }))
                        }
                        placeholder="Add seat #s (e.g. 17, 18 or 20-22)"
                        className="flex-1 px-2.5 py-1 bg-white border border-[#CBD5E1] rounded text-xs font-mono text-[#0B1F3A]"
                      />
                      <button
                        type="button"
                        onClick={() => handleAddSeatsToExistingBlock(block)}
                        className="px-3 py-1 bg-[#123B67] hover:bg-[#1D5288] text-white rounded text-xs font-semibold cursor-pointer shrink-0"
                      >
                        + Add Seats
                      </button>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* 6. Section-Wise Availability & Allocated Seat Order References */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        {/* Section-Wise Breakdown */}
        <div className="lg:col-span-5 bg-white border border-[#E2E8F0] rounded-xl p-5 shadow-2xs space-y-3">
          <h4 className="font-sports font-bold text-lg text-[#0B1F3A] uppercase">
            Section-Wise Availability
          </h4>
          {seatSummary && seatSummary.sectionBreakdown.length > 0 ? (
            <div className="divide-y divide-[#E2E8F0] text-xs">
              {seatSummary.sectionBreakdown.map((sec, idx) => (
                <div key={idx} className="py-2.5 flex items-center justify-between gap-2">
                  <div>
                    <div className="font-bold text-[#0B1F3A]">{sec.grandstand}</div>
                    <div className="text-[11px] text-[#64748B]">{sec.section}</div>
                  </div>
                  <div className="flex items-center gap-2 font-mono text-[11px]">
                    <span className="px-2 py-0.5 rounded bg-emerald-50 text-[#15803D] font-bold">
                      {sec.available} avail
                    </span>
                    {sec.held > 0 && (
                      <span className="px-2 py-0.5 rounded bg-amber-50 text-[#B45309] font-bold">
                        {sec.held} held
                      </span>
                    )}
                    <span className="px-2 py-0.5 rounded bg-blue-50 text-[#123B67] font-bold">
                      {sec.sold} sold
                    </span>
                  </div>
                </div>
              ))}
            </div>
          ) : (
            <p className="text-xs text-[#64748B]">
              Section breakdown appears automatically when seat blocks are configured.
            </p>
          )}
        </div>

        {/* Allocated Seats & Booking References Table */}
        <div className="lg:col-span-7 bg-white border border-[#E2E8F0] rounded-xl p-5 shadow-2xs space-y-3">
          <h4 className="font-sports font-bold text-lg text-[#0B1F3A] uppercase">
            Allocated Seats & Booking References ({allocatedSeatRecords.length})
          </h4>
          {allocatedSeatRecords.length === 0 ? (
            <p className="text-xs text-[#64748B]">
              No seats are currently held or sold in this ticket category. When customers book tickets, their automatically allocated seat numbers and order references appear here.
            </p>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead>
                  <tr className="bg-[#F5F7FA] border-b border-[#E2E8F0] text-[#64748B] font-bold">
                    <th className="p-2.5">Block & Seat</th>
                    <th className="p-2.5">Grandstand / Section</th>
                    <th className="p-2.5">Status</th>
                    <th className="p-2.5">Order / Hold Ref</th>
                    <th className="p-2.5 text-right">Action</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#E2E8F0]">
                  {allocatedSeatRecords.map(({ blockName, seat, matchedOrder }) => (
                    <tr key={seat.id} className="hover:bg-[#F8FAFC]">
                      <td className="p-2.5 font-mono font-bold text-[#0B1F3A]">
                        {blockName} · Seat {seat.seatNumber}
                        {seat.row ? ` (${seat.row})` : ''}
                      </td>
                      <td className="p-2.5 text-[#475569]">
                        {seat.grandstand} · {seat.section}
                      </td>
                      <td className="p-2.5">
                        <span
                          className={`px-2 py-0.5 rounded text-[10px] font-bold uppercase ${
                            seat.status === 'sold'
                              ? 'bg-[#123B67]/10 text-[#123B67]'
                              : 'bg-amber-100 text-amber-800'
                          }`}
                        >
                          {seat.status}
                        </span>
                      </td>
                      <td className="p-2.5 font-mono text-[11px] text-[#123B67]">
                        {seat.orderNumber || seat.reservationReference || 'Active Hold'}
                      </td>
                      <td className="p-2.5 text-right">
                        {matchedOrder ? (
                          <button
                            type="button"
                            onClick={() => onInspectOrder(matchedOrder)}
                            className="px-2.5 py-1 bg-[#123B67] hover:bg-[#1D5288] text-white rounded text-[11px] font-semibold cursor-pointer"
                          >
                            View Order
                          </button>
                        ) : (
                          <span className="text-[11px] text-[#64748B]">In Checkout Hold</span>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
