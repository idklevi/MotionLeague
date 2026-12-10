import {expect,it} from 'vitest';
import {cameraProblem} from './game-entry';

it('maps camera denials to actionable browser-specific guidance',()=>{
  expect(cameraProblem('Permission denied','Firefox/126').detail).toContain('Firefox');
  expect(cameraProblem('NotAllowedError','Version/18 Safari/605.1').detail).toContain('Safari');
  expect(cameraProblem('Permission denied','Chrome/126 Safari/537.36').detail).toContain('site settings');
});

it('distinguishes missing and busy devices from model initialization failures',()=>{
  expect(cameraProblem('NotFoundError','Chrome/126').title).toBe('Camera not found');
  expect(cameraProblem('NotReadableError','Chrome/126').title).toBe('Camera unavailable');
  expect(cameraProblem('GPU initialization failed','Chrome/126').title).toBe('Tracking couldn’t start');
});
