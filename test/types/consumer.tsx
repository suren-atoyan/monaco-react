// A consumer of the BUILT type definitions (dist/index.d.ts). It is compiled,
// never run: `npm run test:types` fails when the published types stop resolving
// under a module resolution mode, or silently lose their types.
import Editor, { DiffEditor, loader, useMonaco } from '@monaco-editor/react';
import type {
  BeforeMount,
  Monaco,
  MonacoDiffEditor,
  OnChange,
  OnMount,
  OnValidate,
} from '@monaco-editor/react';

type IsAny<T> = 0 extends 1 & T ? true : false;
type Assert<T extends true> = T;

// When the `monaco-editor` types do not resolve, these turn into `any` without
// an error under `skipLibCheck`; that is what the assertions catch.
export type MonacoIsNotAny = Assert<IsAny<Monaco> extends true ? false : true>;
export type EditorIsNotAny = Assert<IsAny<Parameters<OnMount>[0]> extends true ? false : true>;
export type DiffEditorIsNotAny = Assert<IsAny<MonacoDiffEditor> extends true ? false : true>;
// @ts-expect-error - a property that does not exist has to be an error
export type Missing = Monaco['editor']['thisDoesNotExist'];

const beforeMount: BeforeMount = (monaco) => {
  monaco.editor.defineTheme('mine', { base: 'vs-dark', inherit: true, rules: [], colors: {} });
};

const onMount: OnMount = (editor, monaco) => {
  editor.focus();
  monaco.editor.setTheme('mine');
};

const onChange: OnChange = (value, event) => {
  void (value ?? '').length;
  void event.changes.length;
};

const onValidate: OnValidate = (markers) => {
  void markers.map((marker) => marker.message);
};

export function App() {
  const monaco = useMonaco();

  void monaco?.editor.getModels();
  loader.config({ paths: { vs: '/vs' } });

  return (
    <>
      <Editor
        height="50vh"
        path="file:///a.ts"
        defaultLanguage="typescript"
        defaultValue=""
        options={{ readOnly: false, minimap: { enabled: false } }}
        beforeMount={beforeMount}
        onMount={onMount}
        onChange={onChange}
        onValidate={onValidate}
      />
      <DiffEditor original="a" modified="b" language="text" keepCurrentModifiedModel />
      {/* @ts-expect-error - not a prop */}
      <Editor notAProp />
    </>
  );
}
