import loader from '@monaco-editor/loader';
export { loader };

import DiffEditor from './DiffEditor';
export * from './DiffEditor/types';
export { DiffEditor };

import useMonaco from './hooks/useMonaco';
export { useMonaco };

import Editor from './Editor';
export * from './Editor/types';
export { Editor };
export default Editor;

// Monaco
// the package's own entry: the deep `esm/vs/editor/editor.api` path is not in the
// `exports` map that monaco-editor has shipped since 0.55, so it stops resolving there
import type * as monaco from 'monaco-editor';
export type Monaco = typeof monaco;

// Default themes
export type Theme = 'vs-dark' | 'light';
