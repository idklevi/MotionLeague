import { cpSync, mkdirSync } from 'node:fs';
mkdirSync('public/pose', { recursive: true });
cpSync('node_modules/@mediapipe/tasks-vision/wasm', 'public/pose/wasm', { recursive: true });
