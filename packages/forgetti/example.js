import { compile } from 'forgetti';
import { readFile } from 'node:fs/promises';

const code = await readFile('./input.js', 'utf-8');
const result = compile(code, { preset: 'react', filename: 'input.jsx' });

console.log(result.code);
