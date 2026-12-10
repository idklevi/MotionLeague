import {cpSync, mkdirSync, readFileSync} from 'node:fs';
const pkg = JSON.parse(readFileSync('node_modules/@mediapipe/tasks-vision/package.json', 'utf8'));
mkdirSync('public/pose', {recursive: true});
cpSync('node_modules/@mediapipe/tasks-vision/wasm', 'public/pose/wasm-' + pkg.version, {recursive: true});
