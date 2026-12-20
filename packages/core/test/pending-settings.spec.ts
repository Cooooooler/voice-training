import type { Profile } from '@vt/shared';
import { describe, expect, it } from 'vitest';
import { applyPendingSettings, buildPlan, nextMonday } from '../src/curriculum';

function profileOf(over: Partial<Profile> = {}): Profile {
  return {
    startDate: '2026-01-05',
    restDays: 2,
    minutes: 20,
    goals: [],
    ...over,
  };
}

describe('nextMonday：设置生效日', () => {
  it('总是严格晚于本周的那个周一', () => {
    expect(nextMonday('2026-01-05')).toBe('2026-01-12'); // 周一 → 下周一
    expect(nextMonday('2026-01-06')).toBe('2026-01-12');
    expect(nextMonday('2026-01-07')).toBe('2026-01-12');
    expect(nextMonday('2026-01-11')).toBe('2026-01-12'); // 周日 → 明天
    expect(nextMonday('2026-01-12')).toBe('2026-01-19'); // 周一 → 再下周一
  });

  it('跨月与跨年也按 7 天推进', () => {
    expect(nextMonday('2025-12-29')).toBe('2026-01-05');
    expect(nextMonday('2025-12-31')).toBe('2026-01-05');
    expect(nextMonday('2026-01-31')).toBe('2026-02-02');
    expect(nextMonday('2024-02-28')).toBe('2024-03-04');
  });
});

describe('applyPendingSettings：到生效日把待生效设置换进 plan', () => {
  it('生效日前返回 false 且不改 plan', () => {
    const plan = buildPlan({
      startDate: '2026-01-05',
      restDays: 2,
      minutes: 20,
    });
    const profile = profileOf({
      pendingRestDays: 4,
      pendingMinutes: 35,
      pendingFrom: '2026-01-12',
    });
    expect(applyPendingSettings(plan, profile, '2026-01-11')).toBe(false);
    expect(plan.restDays).toBe(2);
    expect(plan.minutes).toBe(20);
  });

  it('到了生效日（含当天）切换 restDays 与 minutes 并返回 true', () => {
    const plan = buildPlan({
      startDate: '2026-01-05',
      restDays: 2,
      minutes: 20,
    });
    const profile = profileOf({
      pendingRestDays: 4,
      pendingMinutes: 35,
      pendingFrom: '2026-01-12',
    });
    expect(applyPendingSettings(plan, profile, '2026-01-12')).toBe(true);
    expect(plan.restDays).toBe(4);
    expect(plan.minutes).toBe(35);
    expect(applyPendingSettings(plan, profile, '2026-01-20')).toBe(true);
  });

  it('没有 pendingFrom 时什么都不做；只有 restDays 或只有 minutes 时只改对应项', () => {
    const plan = buildPlan({
      startDate: '2026-01-05',
      restDays: 2,
      minutes: 20,
    });
    expect(
      applyPendingSettings(
        plan,
        profileOf({ pendingRestDays: 4, pendingMinutes: 30 }),
        '2026-06-01',
      ),
    ).toBe(false);
    expect(plan.restDays).toBe(2);
    expect(plan.minutes).toBe(20);

    const onlyRest = buildPlan({
      startDate: '2026-01-05',
      restDays: 2,
      minutes: 20,
    });
    expect(
      applyPendingSettings(
        onlyRest,
        profileOf({ pendingRestDays: 99, pendingFrom: '2026-01-12' }),
        '2026-01-12',
      ),
    ).toBe(true);
    expect(onlyRest.restDays).toBe(6);
    expect(onlyRest.minutes).toBe(20);

    const onlyMin = buildPlan({
      startDate: '2026-01-05',
      restDays: 2,
      minutes: 20,
    });
    expect(
      applyPendingSettings(
        onlyMin,
        profileOf({ pendingMinutes: 100, pendingFrom: '2026-01-12' }),
        '2026-01-12',
      ),
    ).toBe(true);
    expect(onlyMin.restDays).toBe(2);
    expect(onlyMin.minutes).toBe(40);
  });

  it('没有待生效项但有 pendingFrom 时仍返回 true 且 plan 不变', () => {
    const plan = buildPlan({
      startDate: '2026-01-05',
      restDays: 3,
      minutes: 25,
    });
    expect(
      applyPendingSettings(
        plan,
        profileOf({ pendingFrom: '2026-01-12' }),
        '2026-01-12',
      ),
    ).toBe(true);
    expect(plan.restDays).toBe(3);
    expect(plan.minutes).toBe(25);
  });
});
