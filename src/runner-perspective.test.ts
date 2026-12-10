import {expect, it} from 'vitest';
import {avatarTransform, projectTrack} from './runner-perspective';

it('projects lanes symmetrically and spreads them as obstacles approach', () => {
  const left = projectTrack(-.52,1,1000,500);
  const right = projectTrack(.52,1,1000,500);
  const far = projectTrack(.52,4,1000,500);
  expect(left.x + right.x).toBe(1000);
  expect(far.x).toBeGreaterThan(500);
  expect(far.x).toBeLessThan(right.x);
  expect(far.y).toBeLessThan(right.y);
});

it('keeps the avatar planted when a qualified pose drives its crouch', () => {
  const standing = avatarTransform(100,300,80,1);
  const crouching = avatarTransform(100,300,80,.8);
  expect(standing.x).toBe(crouching.x);
  expect(standing.y+80*standing.scaleY).toBe(300);
  expect(crouching.y+80*crouching.scaleY).toBe(300);
});
