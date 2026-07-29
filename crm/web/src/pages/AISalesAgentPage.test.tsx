// @vitest-environment jsdom
import { describe, expect, it } from 'vitest';
import type { Membership } from '../lib/types';
import {
  canManageAIUsageBudget,
  canReadAIUsageBudget,
  parseBudgetDollars,
} from './AISalesAgentPage';

function membership(role: string, permissions: string[] = []): Membership {
  return {
    id: `membership-${role}`,
    role,
    organization_id: 'organization-1',
    workspace_ids: ['workspace-1'],
    permissions,
  };
}

describe('AI usage budget controls', () => {
  it('allows billing and workspace administrators to manage the hard cap', () => {
    expect(canManageAIUsageBudget(membership('billing_admin'))).toBe(true);
    expect(canManageAIUsageBudget(membership('workspace_admin'))).toBe(true);
    expect(canManageAIUsageBudget(membership('analyst'))).toBe(false);
    expect(canManageAIUsageBudget(membership('viewer'))).toBe(false);
  });

  it('honors custom usage and billing permissions without broadening viewer access', () => {
    expect(canReadAIUsageBudget(membership('viewer', ['usage.read']))).toBe(true);
    expect(canManageAIUsageBudget(membership('viewer', ['billing.write']))).toBe(true);
    expect(canReadAIUsageBudget(membership('viewer'))).toBe(false);
  });

  it('converts exact decimal dollars to integer cents within the server limit', () => {
    expect(parseBudgetDollars('0')).toBe(0);
    expect(parseBudgetDollars('125')).toBe(12_500);
    expect(parseBudgetDollars('125.5')).toBe(12_550);
    expect(parseBudgetDollars('1000000.00')).toBe(100_000_000);
  });

  it('rejects ambiguous, negative, over-precision, and over-limit values', () => {
    expect(parseBudgetDollars('')).toBeNull();
    expect(parseBudgetDollars('-1')).toBeNull();
    expect(parseBudgetDollars('01')).toBeNull();
    expect(parseBudgetDollars('1.001')).toBeNull();
    expect(parseBudgetDollars('1000000.01')).toBeNull();
    expect(parseBudgetDollars('Infinity')).toBeNull();
  });
});
