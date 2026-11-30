import { describe, expect, it } from 'vite-plus/test';
import {
  resolveStageLifecycle,
  resolveStageName,
  STAGE_CONFIG,
  usesCloudFrontFreePlan,
} from '../../../lib/stage-name.ts';

describe('resolveStageName', () => {
  it('normalizes invalid characters', () => {
    expect(resolveStageName('Feature/New API')).toBe('feature-new-api');
  });

  it('truncates stage names to maxLength', () => {
    expect(
      resolveStageName('feature-this-name-is-way-too-long-for-stage', {
        maxLength: 20,
      }),
    ).toBe('feature-this-name-is');
  });

  it('keeps final stage name within maxLength after letter-prefix normalization', () => {
    const stageName = resolveStageName('1-feature', { maxLength: 1 });

    expect(stageName).toBe('s');
    expect(stageName).toHaveLength(1);
  });

  it('prefixes reserved names in ephemeral lifecycle', () => {
    expect(
      resolveStageName('main', {
        lifecycle: 'ephemeral',
      }),
    ).toBe('feature-main');
  });

  it('prefixes prod in ephemeral lifecycle', () => {
    expect(
      resolveStageName('prod', {
        lifecycle: 'ephemeral',
      }),
    ).toBe('feature-prod');
  });

  it('keeps reserved names in permanent lifecycle', () => {
    expect(
      resolveStageName('prod', {
        lifecycle: 'permanent',
      }),
    ).toBe('prod');
  });

  it('prefixes the permanent test stage when the deploy is ephemeral', () => {
    expect(resolveStageName('test', { lifecycle: 'ephemeral' })).toBe('feature-test');
  });

  it('keeps the test stage name when the deploy is permanent', () => {
    expect(resolveStageName('test', { lifecycle: 'permanent' })).toBe('test');
  });

  it('returns deterministic output for deploy and destroy style refs', () => {
    const featureBranch = 'feature/main';
    const deployStage = resolveStageName(featureBranch, { lifecycle: 'ephemeral' });
    const destroyStage = resolveStageName(featureBranch, { lifecycle: 'ephemeral' });

    expect(deployStage).toBe('feature-main');
    expect(destroyStage).toBe(deployStage);
  });
});

describe('STAGE_CONFIG', () => {
  it('sets lifecycle explicitly for the known stages', () => {
    expect(STAGE_CONFIG).toEqual({
      prod: { lifecycle: 'permanent' },
      main: { lifecycle: 'permanent' },
      test: { lifecycle: 'permanent' },
    });
  });
});

describe('resolveStageLifecycle', () => {
  it('classifies a branch stage as ephemeral', () => {
    expect(resolveStageLifecycle('feature-checkout')).toBe('ephemeral');
  });

  it('classifies the dev fallback as an ephemeral stage', () => {
    expect(resolveStageName(undefined, { fallbackStage: 'dev', lifecycle: 'permanent' })).toBe(
      'dev',
    );
    expect(resolveStageLifecycle('dev')).toBe('ephemeral');
  });

  it('classifies test as permanent', () => {
    expect(resolveStageLifecycle('test')).toBe('permanent');
  });

  it('classifies main as permanent', () => {
    expect(resolveStageLifecycle('main')).toBe('permanent');
  });

  it('classifies prod as permanent', () => {
    expect(resolveStageLifecycle('prod')).toBe('permanent');
  });
});

describe('usesCloudFrontFreePlan', () => {
  it('follows the stage, so a permanent test stage stays off the Free plan', () => {
    expect(usesCloudFrontFreePlan('main')).toBe(true);
    expect(usesCloudFrontFreePlan('prod')).toBe(true);
    expect(usesCloudFrontFreePlan('test')).toBe(false);
    expect(usesCloudFrontFreePlan('dev')).toBe(false);
    expect(usesCloudFrontFreePlan('feature-checkout')).toBe(false);
  });
});
