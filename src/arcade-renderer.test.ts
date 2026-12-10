import {afterEach, expect, it, vi} from 'vitest';
import {drawCourse} from './arcade-canvas';
import {createArcadeRenderer} from './arcade-renderer';
import type {ObstacleRun} from './obstacle-run';

vi.mock('./arcade-canvas', () => ({drawCourse:vi.fn()}));

const canvas = {} as HTMLCanvasElement;
const pose = {lane:0, duck:false} as const;
const newRound = () => ({} as ObstacleRun);

afterEach(() => {
  vi.unstubAllGlobals();
  vi.clearAllMocks();
});

it('falls back after sustained slow frames and tries enhanced graphics in the next round', () => {
  vi.stubGlobal('Image',class {});
  const renderer = createArcadeRenderer();
  const first = newRound();
  renderer.draw(canvas,0,first,pose,false,'auto');
  renderer.draw(canvas,5000,first,pose,false,'auto');
  expect(drawCourse).toHaveBeenLastCalledWith(canvas,5000,first,pose,true,expect.objectContaining({lane:0}));

  for (let time = 5035; time <= 6470; time += 35) {
    renderer.draw(canvas,time,first,pose,false,'auto');
  }
  expect(drawCourse).toHaveBeenLastCalledWith(canvas,6470,first,pose,true);
  renderer.draw(canvas,6486,first,pose,false,'auto');
  expect(drawCourse).toHaveBeenLastCalledWith(canvas,6486,first,pose,true);

  const second = newRound();
  renderer.draw(canvas,6502,second,pose,false,'auto');
  expect(drawCourse).toHaveBeenLastCalledWith(canvas,6502,second,pose,true,expect.objectContaining({lane:0}));
});

it('uses the explicit lightweight setting without requesting an image', () => {
  const image = vi.fn();
  vi.stubGlobal('Image',image);
  const run = newRound();
  createArcadeRenderer().draw(canvas,0,run,pose,true,'lite');
  expect(image).not.toHaveBeenCalled();
  expect(drawCourse).toHaveBeenLastCalledWith(canvas,0,run,pose,false);
});
