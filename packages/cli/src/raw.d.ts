/** `import text from './file.css?raw'`: the file's text (esbuild plugin in build.mjs; Vite does it natively in tests). */
declare module '*?raw' {
  const text: string;
  export default text;
}
