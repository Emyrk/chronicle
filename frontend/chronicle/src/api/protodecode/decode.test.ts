import { create, toBinary } from '@bufbuild/protobuf';
import { AuraSchema, AuraTransition, CombatantGearGemSchema, CombatantGearSlotSchema, CombatantInfoSchema, CombatantInfoV22Schema, ConsumeSchema, DamageSchema, EventMetaSchema, EvidenceConfidence, EvidenceKind, ExtraAttackSchema, ResourceChangeSchema, ResurrectionSchema, UnitPositionSchema, UnitResourcesSchema, School, SlainSchema, SpellDataSchema } from '@/api/proto/chronicle_pb';
import { describe, it, expect } from 'vitest';
import { CombatantInfoDecoder, AuraDecoder, FastCombatantInfoCursor, FastConsumeCursor, FastDamageCursor, FastExtraAttackCursor, FastResourceChangeCursor, FastResurrectionCursor, FastUnitPositionCursor, FastUnitResourcesCursor, FastSlainCursor, readVarint, readVarint64, parseAllHeaders } from './decode';

describe('readVarint', () => {
  it('reads single-byte varints', () => {
    // Values 0-127 fit in a single byte
    const data = new Uint8Array([0x00]); // 0
    expect(readVarint(data, 0)).toEqual({ value: 0, bytesRead: 1 });

    const data2 = new Uint8Array([0x01]); // 1
    expect(readVarint(data2, 0)).toEqual({ value: 1, bytesRead: 1 });

    const data3 = new Uint8Array([0x7f]); // 127
    expect(readVarint(data3, 0)).toEqual({ value: 127, bytesRead: 1 });
  });

  it('reads multi-byte varints', () => {
    // 128 = 0x80 = 10000000 in binary
    // As varint: 0x80 0x01 (continuation bit set on first byte)
    const data = new Uint8Array([0x80, 0x01]); // 128
    expect(readVarint(data, 0)).toEqual({ value: 128, bytesRead: 2 });

    // 300 = 0x12c = 100101100 in binary
    // As varint: 0xac 0x02
    const data2 = new Uint8Array([0xac, 0x02]); // 300
    expect(readVarint(data2, 0)).toEqual({ value: 300, bytesRead: 2 });

    // 16384 = 0x4000
    // As varint: 0x80 0x80 0x01
    const data3 = new Uint8Array([0x80, 0x80, 0x01]); // 16384
    expect(readVarint(data3, 0)).toEqual({ value: 16384, bytesRead: 3 });
  });

  it('reads varint at offset', () => {
    const data = new Uint8Array([0xff, 0xff, 0x7f]); // padding, then 127
    expect(readVarint(data, 2)).toEqual({ value: 127, bytesRead: 1 });
  });

  it('throws on truncated varint', () => {
    // Continuation bit set but no more bytes
    const data = new Uint8Array([0x80]);
    expect(() => readVarint(data, 0)).toThrow('Unexpected end of data');
  });

  it('throws on varint too long for 32-bit', () => {
    // More than 5 bytes with continuation bits
    const data = new Uint8Array([0x80, 0x80, 0x80, 0x80, 0x80, 0x80]);
    expect(() => readVarint(data, 0)).toThrow('Varint too long');
  });
});

describe('readVarint64', () => {
  it('reads 64-bit varints', () => {
    // Small values work the same
    const data = new Uint8Array([0x01]);
    expect(readVarint64(data, 0)).toEqual({ value: 1n, bytesRead: 1 });

    // Large value: Unix timestamp in milliseconds (e.g., 1706000000000)
    // This is larger than 32-bit max
    // 1706000000000 = 0x18D4A50D800
    // As varint: 0x80 0xb0 0x94 0xa8 0x8d 0x63
    const timestampMs = 1706000000000n;
    const varintBytes = encodeVarint64(timestampMs);
    const result = readVarint64(new Uint8Array(varintBytes), 0);
    expect(result.value).toBe(timestampMs);
  });

  it('throws on varint too long for 64-bit', () => {
    // More than 10 bytes with continuation bits
    const data = new Uint8Array([0x80, 0x80, 0x80, 0x80, 0x80, 0x80, 0x80, 0x80, 0x80, 0x80, 0x80]);
    expect(() => readVarint64(data, 0)).toThrow('Varint too long');
  });
});

describe('FastCombatantInfoCursor', () => {
  it('preserves empty gem positions', () => {
    const message = create(CombatantInfoSchema, {
      meta: create(EventMetaSchema, { index: 8, offsetMilli: 2000n }),
      guid: '0xPLAYER',
      name: 'Player',
      gear: [create(CombatantGearSlotSchema, {
        itemId: 51396,
        gemEnchantIds: [0, 0, 3637, 0],
        itemLevel: 120,
        bonusIds: [6652, 10356],
        gems: [
          create(CombatantGearGemSchema, { itemId: 25897, itemLevel: 70 }),
          create(CombatantGearGemSchema, { itemId: 24057, itemLevel: 70 }),
        ],
      })],
    });
    const encoded = toBinary(CombatantInfoSchema, message);
    const messageData = new Uint8Array([...encodeVarint(encoded.length), ...encoded]);
    const payload = buildPayload('encounter', 1706000000000n, 1, messageData.length, messageData);

    const cursor = new FastCombatantInfoCursor(payload);

    const gear = cursor.next()?.gear[0];
    expect(gear?.gemEnchantIds).toEqual([0, 0, 3637, 0]);
    expect(gear?.itemLevel).toBe(120);
    expect(gear?.bonusIds).toEqual([6652, 10356]);
    expect(gear?.gems).toEqual([
      { itemId: 25897, itemLevel: 70 },
      { itemId: 24057, itemLevel: 70 },
    ]);
  });

  it('decodes optional modern stats and resets absent values', () => {
    const withStats = toBinary(CombatantInfoSchema, create(CombatantInfoSchema, {
      v22: create(CombatantInfoV22Schema, {
        teamId: 100,
        strength: 101,
        agility: 102,
        stamina: 103,
        intellect: 104,
        dodge: 105,
        parry: 106,
        block: 107,
        unknownStat: 108,
        meleeCritRating: 109,
        rangedCritRating: 110,
        spellCritRating: 111,
        speed: 112,
        leech: 113,
        meleeHasteRating: 114,
        rangedHasteRating: 115,
        spellHasteRating: 116,
        avoidance: 117,
        mastery: 118,
        damageDoneVersatility: 119,
        healingDoneVersatility: 120,
        damageTakenVersatility: 121,
        additionalUnknownStat: 122,
        armor: 123,
        specId: 124,
      }),
    }));
    const withoutStats = toBinary(CombatantInfoSchema, create(CombatantInfoSchema, {
      guid: '0xPLAYER',
    }));
    const messageData = new Uint8Array([
      ...encodeVarint(withStats.length),
      ...withStats,
      ...encodeVarint(withoutStats.length),
      ...withoutStats,
    ]);
    const payload = buildPayload('encounter', 1706000000000n, 2, messageData.length, messageData);
    const cursor = new FastCombatantInfoCursor(payload);

    expect(cursor.next()).toMatchObject({
      v22: {
        teamId: 100,
        strength: 101,
        agility: 102,
        stamina: 103,
        intellect: 104,
        dodge: 105,
        parry: 106,
        block: 107,
        unknownStat: 108,
        meleeCritRating: 109,
        rangedCritRating: 110,
        spellCritRating: 111,
        speed: 112,
        leech: 113,
        meleeHasteRating: 114,
        rangedHasteRating: 115,
        spellHasteRating: 116,
        avoidance: 117,
        mastery: 118,
        damageDoneVersatility: 119,
        healingDoneVersatility: 120,
        damageTakenVersatility: 121,
        additionalUnknownStat: 122,
        armor: 123,
        specId: 124,
      },
    });
    expect(cursor.next()).toMatchObject({
      guid: '0xPLAYER',
      v22: null,
    });
  });
});

describe('unit telemetry cursors', () => {
  it('decodes unit position snapshots', () => {
    const message = create(UnitPositionSchema, {
      meta: create(EventMetaSchema, { index: 2, offsetMilli: 500n }),
      unit: '0xUNIT',
      x: 1751.67,
      y: 1697.84,
      z: 42.5,
      mapId: 1420,
      floor: 2,
      facing: 4.4674,
    });
    const encoded = toBinary(UnitPositionSchema, message);
    const messageData = new Uint8Array([...encodeVarint(encoded.length), ...encoded]);
    const payload = buildPayload('encounter', 1706000000000n, 1, messageData.length, messageData);

    expect(new FastUnitPositionCursor(payload).next()).toMatchObject({
      type: 'unit_position',
      index: 2,
      offsetMilli: 500,
      unit: '0xUNIT',
      x: 1751.67,
      y: 1697.84,
      z: 42.5,
      mapId: 1420,
      floor: 2,
      facing: 4.4674,
    });
  });

  it('skips a whole position encounter without decoding it', () => {
    const segment = (encounterID: string, unit: string) => {
      const encoded = toBinary(UnitPositionSchema, create(UnitPositionSchema, { meta: create(EventMetaSchema, { index: 1 }), unit, mapId: 1 }));
      const messageData = new Uint8Array([...encodeVarint(encoded.length), ...encoded]);
      return buildPayload(encounterID, 1706000000000n, 1, messageData.length, messageData);
    };
    const first = segment('first', '0xFIRST');
    const second = segment('second', '0xSECOND');
    const payload = new Uint8Array([...first, ...second]);

    const cursor = new FastUnitPositionCursor(payload);
    expect(cursor.skipEncounter()).toBe(true);
    expect(cursor.currentHeader?.encounterID).toBe('second');
    expect(cursor.next()).toMatchObject({ unit: '0xSECOND' });
    expect(cursor.skipEncounter()).toBe(false);
    expect(cursor.currentHeader).toBeNull();
  });

  it('preserves missing optional position fields', () => {
    const message = create(UnitPositionSchema, {
      meta: create(EventMetaSchema, { index: 2, offsetMilli: 500n }),
      unit: '0xUNIT',
      x: 1751.67,
      y: 1697.84,
      mapId: 1420,
    });
    const encoded = toBinary(UnitPositionSchema, message);
    const messageData = new Uint8Array([...encodeVarint(encoded.length), ...encoded]);
    const payload = buildPayload('encounter', 1706000000000n, 1, messageData.length, messageData);

    expect(new FastUnitPositionCursor(payload).next()).toMatchObject({
      type: 'unit_position',
      facing: undefined,
      z: undefined,
      floor: undefined,
    });
  });

  it('decodes unit resource snapshots', () => {
    const message = create(UnitResourcesSchema, {
      meta: create(EventMetaSchema, { index: 3, offsetMilli: 500n }),
      unit: '0xUNIT',
      currentHealth: 5000n,
      maximumHealth: 6000n,
      absorb: 1200,
      powerType: 'Mana',
      currentPower: 3000,
      maximumPower: 4000,
      attackPower: 100,
      spellPower: 250,
      unitLevel: 22,
      armor: 900,
    });
    const encoded = toBinary(UnitResourcesSchema, message);
    const messageData = new Uint8Array([...encodeVarint(encoded.length), ...encoded]);
    const payload = buildPayload('encounter', 1706000000000n, 1, messageData.length, messageData);

    expect(new FastUnitResourcesCursor(payload).next()).toMatchObject({
      type: 'unit_resources',
      index: 3,
      offsetMilli: 500,
      unit: '0xUNIT',
      currentHealth: 5000,
      maximumHealth: 6000,
      absorb: 1200,
      powerType: 'Mana',
      currentPower: 3000,
      maximumPower: 4000,
      attackPower: 100,
      spellPower: 250,
      unitLevel: 22,
      averageItemLevel: null,
      armor: 900,
    });
  });
});

describe('FastDamageCursor', () => {
  it('promotes the legacy school to a one-element schools array', () => {
    const message = create(DamageSchema, {
      target: '0xTARGET',
      sourceName: 'Fireball',
      school: School.Fire,
    });
    const encoded = toBinary(DamageSchema, message);
    const messageData = new Uint8Array([...encodeVarint(encoded.length), ...encoded]);
    const payload = buildPayload('encounter', 1706000000000n, 1, messageData.length, messageData);

    const cursor = new FastDamageCursor(payload);

    expect(cursor.next()?.schools).toEqual([School.Fire]);
  });

  it('decodes every spell school', () => {
    const message = create(DamageSchema, {
      meta: create(EventMetaSchema, { index: 9, offsetMilli: 2500n }),
      target: '0xTARGET',
      sourceName: 'Frostfire Bolt',
      school: School.Fire,
      schools: [School.Fire, School.Frost],
    });
    const encoded = toBinary(DamageSchema, message);
    const messageData = new Uint8Array([...encodeVarint(encoded.length), ...encoded]);
    const payload = buildPayload('encounter', 1706000000000n, 1, messageData.length, messageData);

    const cursor = new FastDamageCursor(payload);

    expect(cursor.next()).toMatchObject({
      schools: [School.Fire, School.Frost],
    });
  });
});

describe('FastExtraAttackCursor', () => {
  it('decodes extra-attack spell data', () => {
    const message = create(ExtraAttackSchema, {
      meta: create(EventMetaSchema, { index: 10, offsetMilli: 2750n }),
      target: '0xTARGET',
      amount: 2,
      sourceName: 'Windfury Attack',
      spellData: create(SpellDataSchema, { id: 25504, name: 'Windfury Attack', attackOutcome: 7 }),
    });
    const encoded = toBinary(ExtraAttackSchema, message);
    const messageData = new Uint8Array([...encodeVarint(encoded.length), ...encoded]);
    const payload = buildPayload('encounter', 1706000000000n, 1, messageData.length, messageData);

    const cursor = new FastExtraAttackCursor(payload);

    expect(cursor.next()).toMatchObject({
      type: 'extra_attack',
      sourceName: 'Windfury Attack',
      spellId: 25504,
      spellAttackOutcome: 7,
    });
  });
});

describe('FastResourceChangeCursor', () => {
  it('decodes resource spell data', () => {
    const message = create(ResourceChangeSchema, {
      meta: create(EventMetaSchema, { index: 9, offsetMilli: 2500n }),
      caster: '0xSOURCE',
      target: '0xTARGET',
      sourceName: 'Mana Tide Totem',
      amount: 120,
      overResource: 20,
      resourceType: 'Mana',
      direction: 'Gain',
      spellData: create(SpellDataSchema, { id: 16190, name: 'Mana Tide Totem', attackOutcome: 7 }),
    });
    const encoded = toBinary(ResourceChangeSchema, message);
    const messageData = new Uint8Array([...encodeVarint(encoded.length), ...encoded]);
    const payload = buildPayload('encounter', 1706000000000n, 1, messageData.length, messageData);

    const cursor = new FastResourceChangeCursor(payload);

    expect(cursor.next()).toMatchObject({
      type: 'resource_change',
      sourceName: 'Mana Tide Totem',
      resourceType: 'Mana',
      spellId: 16190,
      spellAttackOutcome: 7,
    });
  });
});

describe('FastSlainCursor', () => {
  it('decodes attribution spell data', () => {
    const attribution = create(DamageSchema, {
      caster: '0xSOURCE',
      sourceName: 'Shadow Bolt',
      target: '0xTARGET',
      amount: 900,
      school: 6,
      spellData: create(SpellDataSchema, { id: 11659, name: 'Shadow Bolt', attackOutcome: 7 }),
    });
    const message = create(SlainSchema, {
      meta: create(EventMetaSchema, { index: 11, offsetMilli: 3000n }),
      target: '0xTARGET',
      caster: '0xSOURCE',
      attribution,
    });
    const encoded = toBinary(SlainSchema, message);
    const messageData = new Uint8Array([...encodeVarint(encoded.length), ...encoded]);
    const payload = buildPayload('encounter', 1706000000000n, 1, messageData.length, messageData);

    const cursor = new FastSlainCursor(payload);

    expect(cursor.next()).toMatchObject({
      type: 'slain',
      attribution: {
        sourceName: 'Shadow Bolt',
        spellId: 11659,
        spellAttackOutcome: 7,
      },
    });
  });
});

describe('FastResurrectionCursor', () => {
  it('decodes source, target, and spell', () => {
    const message = create(ResurrectionSchema, {
      meta: create(EventMetaSchema, { index: 12, offsetMilli: 3456n, isSynthetic: true }),
      source: '0xSOURCE',
      target: '0xTARGET',
      spell: create(SpellDataSchema, { id: 48949, name: 'Redemption' }),
    });
    const encoded = toBinary(ResurrectionSchema, message);
    const messageData = new Uint8Array([...encodeVarint(encoded.length), ...encoded]);
    const payload = buildPayload('encounter', 1706000000000n, 1, messageData.length, messageData);

    const cursor = new FastResurrectionCursor(payload);
    const decoded = cursor.next();

    expect(decoded).toMatchObject({
      type: 'ressurection',
      index: 12,
      offsetMilli: 3456,
      source: '0xSOURCE',
      target: '0xTARGET',
      spell: { id: 48949, name: 'Redemption' },
      isSynthetic: true,
    });
  });
});

describe('FastConsumeCursor', () => {
  it('decodes stable IDs, optional timestamps, amount, and resource type', () => {
    const message = create(ConsumeSchema, {
      meta: create(EventMetaSchema, { index: 21, offsetMilli: -1500n, isSynthetic: true }),
      consumeId: 'consume-a',
      evidenceId: 'evidence-resource',
      player: '0xPLAYER',
      itemId: 13442,
      itemName: 'Mighty Rage Potion',
      candidateItemIds: [13442, 13443],
      spellData: create(SpellDataSchema, { id: 17528, name: 'Mighty Rage' }),
      kind: EvidenceKind.EvidenceResource,
      confidence: EvidenceConfidence.ConfidenceAmbiguous,
      consumedAtUnixMilli: 1705999999000n,
      observedAtUnixMilli: 1706000000000n,
      amount: 45,
      resourceType: 'Rage',
      isProjection: true,
    });
    const encoded = toBinary(ConsumeSchema, message);
    const messageData = new Uint8Array([...encodeVarint(encoded.length), ...encoded]);
    const payload = buildPayload('encounter', 1706000000000n, 1, messageData.length, messageData);

    const decoded = new FastConsumeCursor(payload).next();

    expect(decoded).toMatchObject({
      type: 'consume',
      index: 21,
      offsetMilli: -1500,
      isSynthetic: true,
      consumeId: 'consume-a',
      evidenceId: 'evidence-resource',
      player: '0xPLAYER',
      itemId: 13442,
      itemName: 'Mighty Rage Potion',
      candidateItemIds: [13442, 13443],
      spell: { id: 17528, name: 'Mighty Rage' },
      kind: EvidenceKind.EvidenceResource,
      confidence: EvidenceConfidence.ConfidenceAmbiguous,
      consumedAtUnixMilli: 1705999999000,
      observedAtUnixMilli: 1706000000000,
      amount: 45,
      resourceType: 'Rage',
      isProjection: true,
    });
  });
});

describe('AuraDecoder', () => {
  it('decodes aura caster, transition, buff state, and synthetic metadata', () => {
    const decoder = new AuraDecoder();
    const aura = create(AuraSchema, {
      meta: create(EventMetaSchema, { isSynthetic: true }),
      target: '0xTARGET',
      caster: '0xCASTER',
      spellName: 'Power Word: Shield',
      currentAmount: 1,
      isBuff: true,
      transition: AuraTransition.TransitionRefreshed,
    });
    const encoded = toBinary(AuraSchema, aura);

    expect(decoder.decode(encoded, 0, encoded.length)).toMatchObject({
      target: '0xTARGET',
      caster: '0xCASTER',
      spellName: 'Power Word: Shield',
      amount: 1,
      transition: AuraTransition.TransitionRefreshed,
      isBuff: true,
      isSynthetic: true,
    });
  });

  it('resets optional caster, transition, buff state, and synthetic metadata', () => {
    const decoder = new AuraDecoder();
    const populated = toBinary(AuraSchema, create(AuraSchema, {
      meta: create(EventMetaSchema, { isSynthetic: true }),
      caster: '0xCASTER',
      transition: AuraTransition.TransitionRefreshed,
      isBuff: true,
    }));
    decoder.decode(populated, 0, populated.length);

    const emptyAura = new Uint8Array([]);
    expect(decoder.decode(emptyAura, 0, emptyAura.length)).toMatchObject({
      caster: null,
      transition: AuraTransition.TransitionUnknown,
      isBuff: false,
      isSynthetic: false,
    });
  });
});

describe('parseAllHeaders', () => {
  it('parses empty data', () => {
    const data = new Uint8Array([]);
    const headers = parseAllHeaders(data);
    expect(headers).toEqual([]);
  });

  it('parses single encounter header', () => {
    // Build a minimal valid payload:
    // - encounterID: "enc1" (length 4)
    // - timestamp: 1706000000000
    // - count: 0
    // - dataLength: 0
    const encounterID = "enc1";
    const timestamp = 1706000000000n;
    const count = 0;
    const dataLength = 0;

    const data = buildPayload(encounterID, timestamp, count, dataLength, new Uint8Array(0));
    const headers = parseAllHeaders(data);

    expect(headers).toHaveLength(1);
    expect(headers[0].encounterID).toBe(encounterID);
    expect(headers[0].count).toBe(count);
    expect(headers[0].dataLength).toBe(dataLength);
  });

  it('parses multiple encounter headers', () => {
    const enc1 = buildPayload("encounter-1", 1706000000000n, 5, 100, new Uint8Array(100));
    const enc2 = buildPayload("encounter-2", 1706001000000n, 10, 200, new Uint8Array(200));

    const combined = new Uint8Array(enc1.length + enc2.length);
    combined.set(enc1, 0);
    combined.set(enc2, enc1.length);

    const headers = parseAllHeaders(combined);

    expect(headers).toHaveLength(2);
    expect(headers[0].encounterID).toBe("encounter-1");
    expect(headers[0].count).toBe(5);
    expect(headers[0].dataLength).toBe(100);
    expect(headers[1].encounterID).toBe("encounter-2");
    expect(headers[1].count).toBe(10);
    expect(headers[1].dataLength).toBe(200);
  });
});

// Helper: encode a bigint as a varint
function encodeVarint64(value: bigint): number[] {
  const bytes: number[] = [];
  while (value > 0x7fn) {
    bytes.push(Number(value & 0x7fn) | 0x80);
    value >>= 7n;
  }
  bytes.push(Number(value));
  return bytes;
}

// Helper: encode a number as a varint
function encodeVarint(value: number): number[] {
  const bytes: number[] = [];
  while (value > 0x7f) {
    bytes.push((value & 0x7f) | 0x80);
    value >>>= 7;
  }
  bytes.push(value);
  return bytes;
}

// Helper: build a payload with header
function buildPayload(
  encounterID: string,
  timestamp: bigint,
  count: number,
  dataLength: number,
  messageData: Uint8Array
): Uint8Array {
  const encoder = new TextEncoder();
  const encBytes = encoder.encode(encounterID);

  const parts: number[] = [
    ...encodeVarint(encBytes.length),
    ...encBytes,
    ...encodeVarint64(timestamp),
    ...encodeVarint(count),
    ...encodeVarint(dataLength),
  ];

  const result = new Uint8Array(parts.length + messageData.length);
  result.set(parts, 0);
  result.set(messageData, parts.length);
  return result;
}

describe('inferred combatant specialization', () => {
  it('decodes evidence without talents and resets it on the next event', () => {
    const decoder = new CombatantInfoDecoder();
    const data = toBinary(CombatantInfoSchema, create(CombatantInfoSchema, {
      inferredSpecialization: { spec: 'Retribution', spellId: 35395 },
    }));
    const decoded = decoder.decode(data, 0, data.length);
    expect(decoded.inferredSpecialization).toEqual({ spec: 'Retribution', spellId: 35395 });
    expect(decoded.talents).toBeNull();
    expect(decoder.decode(new Uint8Array(), 0, 0).inferredSpecialization).toBeNull();
  });
});
