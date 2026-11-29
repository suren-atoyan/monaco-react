import React, { useState, useEffect, useRef, useCallback, type ReactElement } from 'react';
import loader from '@monaco-editor/loader';
import useMount from '../hooks/useMount';
import useUpdate from '../hooks/useUpdate';
import { type editor } from 'monaco-editor';
import {
  noop,
  getModel,
  getOrCreateModel,
  disposeModelIfUnused,
  readModelValue,
  replaceModelValue,
} from '../utils';
import { type EditorProps } from './types';
import { type Monaco } from '..';
import MonacoContainer from '../MonacoContainer';

/**
 * Saved view states (cursor, selection, scroll), by model. Weak, so an entry
 * goes away with its model. Shared between editors on purpose: an editor
 * mounted on a model that was kept alive finds what the previous one left.
 */
const viewStates = new WeakMap<editor.ITextModel, editor.ICodeEditorViewState>();

/**
 * What an editor leaves behind when React disconnects its effects without
 * unmounting it (`<Activity>` hide, Fast Refresh, a boundary that suspends
 * again in StrictMode), so the editor that is created on reconnect continues
 * where the user was. Undo history does not survive a model that was disposed.
 */
type Draft = {
  /** the path the model was resolved from */
  path: string;
  /** the text, unless the model was to be kept anyway (or is too large to read) */
  value?: string;
  /** the model, when it outlived the editor: kept, or still shown by another editor */
  model?: editor.ITextModel;
  viewState: editor.ICodeEditorViewState | null;
};

function Editor({
  defaultValue,
  defaultLanguage,
  defaultPath,
  value,
  language,
  path,
  /* === */
  theme = 'light',
  line,
  loading = 'Loading...',
  options = {},
  overrideServices = {},
  saveViewState = true,
  keepCurrentModel = false,
  /* === */
  width = '100%',
  height = '100%',
  className,
  wrapperProps = {},
  /* === */
  beforeMount = noop,
  onMount = noop,
  onChange,
  onValidate = noop,
}: EditorProps): ReactElement {
  const [isEditorReady, setIsEditorReady] = useState(false);
  const [isMonacoMounting, setIsMonacoMounting] = useState(true);
  const monacoRef = useRef<Monaco | null>(null);
  const editorRef = useRef<editor.IStandaloneCodeEditor | null>(null);
  const containerRef = useRef<HTMLDivElement | null>(null);
  const onMountRef = useRef(onMount);
  const beforeMountRef = useRef(beforeMount);
  const preventCreation = useRef(false);
  const preventTriggerChangeEvent = useRef<boolean>(false);
  const draftRef = useRef<Draft | null>(null);
  const modelPath = path || defaultPath || '';
  // the path the attached model was resolved from; `modelPath` can move on
  // without the model (a `defaultPath` that changes is not followed)
  const attachedPathRef = useRef(modelPath);
  // the props as of the last commit, for code that runs later than the render
  // that created it: the unmount cleanup, above all
  const latestRef = useRef({ keepCurrentModel, saveViewState });

  // must stay the first effect: the effects below read these refs
  useEffect(() => {
    onMountRef.current = onMount;
    beforeMountRef.current = beforeMount;
    latestRef.current = { keepCurrentModel, saveViewState };
  });

  useMount(() => {
    const cancelable = loader.init();

    cancelable
      .then((monaco) => {
        monacoRef.current = monaco;
        setIsMonacoMounting(false);
      })
      .catch(
        (error) =>
          error?.type !== 'cancelation' && console.error('Monaco initialization: error:', error),
      );

    return () => (editorRef.current ? disposeEditor() : cancelable.cancel());
  });

  useUpdate(
    () => {
      const editor = editorRef.current;
      const monaco = monacoRef.current;
      // no editor while effects are disconnected: creating a model here would orphan it
      if (!editor || !monaco) return;

      // on a switch an existing model is shown as it is; a `value` that changes
      // with the path is written by the effect below
      const model = resolveModel(monaco, value ?? defaultValue ?? '', false);
      const previousModel = editor.getModel();

      attachedPathRef.current = modelPath;

      if (model !== previousModel) {
        if (saveViewState && previousModel) {
          const viewState = editor.saveViewState();
          if (viewState) viewStates.set(previousModel, viewState);
        }

        editor.setModel(model);

        if (saveViewState) editor.restoreViewState(viewStates.get(model) ?? null);
      }

      // a controlled language holds for whichever model is attached
      if (language) monaco.editor.setModelLanguage(model, language);
    },
    [path],
    isEditorReady,
  );

  useUpdate(
    () => {
      editorRef.current?.updateOptions(options);
    },
    [options],
    isEditorReady,
  );

  useUpdate(
    () => {
      const editor = editorRef.current;
      const model = editor?.getModel();
      // `null` is not a value the types allow, but it must not take the page down
      if (!editor || !model || value == null) return;
      if (value === model.getValue()) return;

      // a write that comes from the `value` prop is not a change to report
      preventTriggerChangeEvent.current = true;

      try {
        if (editor.getOption(monacoRef.current!.editor.EditorOption.readOnly)) {
          // edits are refused by a read-only editor, so the text is set on the model
          editor.setValue(value);
        } else {
          editor.executeEdits('', [
            {
              range: model.getFullModelRange(),
              text: value,
              forceMoveMarkers: true,
            },
          ]);

          editor.pushUndoStop();
        }
      } finally {
        preventTriggerChangeEvent.current = false;
      }
    },
    [value],
    isEditorReady,
  );

  useUpdate(
    () => {
      const model = editorRef.current?.getModel();
      if (isEditorReady && model && language) {
        monacoRef.current?.editor.setModelLanguage(model, language);
      }
    },
    [language, isEditorReady],
    isEditorReady,
  );

  useUpdate(
    () => {
      // reason for undefined check: https://github.com/suren-atoyan/monaco-react/pull/188
      if (line !== undefined) {
        editorRef.current?.revealLine(line);
      }
    },
    [line],
    isEditorReady,
  );

  useUpdate(
    () => {
      monacoRef.current?.editor.setTheme(theme);
    },
    [theme],
    isEditorReady,
  );

  /**
   * The model for the current props. A model that already exists at the path is
   * reused; when the editor is being created, a controlled `value` is written
   * into it, as one undoable edit (#799). A new model starts from `initialValue`.
   */
  function resolveModel(monaco: Monaco, initialValue: string, isCreation: boolean) {
    const existingModel = getModel(monaco, modelPath);

    if (existingModel) {
      if (isCreation && value != null) replaceModelValue(existingModel, value);

      return existingModel;
    }

    return getOrCreateModel(monaco, initialValue, defaultLanguage || language || '', modelPath);
  }

  const createEditor = useCallback(() => {
    if (!containerRef.current || !monacoRef.current) return;
    if (!preventCreation.current) {
      const monaco = monacoRef.current;

      beforeMountRef.current(monaco);

      const draft = draftRef.current?.path === modelPath ? draftRef.current : null;
      draftRef.current = null;

      let model: editor.ITextModel | null;

      if (options.model !== undefined && !options.model?.isDisposed()) {
        // a model handed over through `options` is shown as it is, and nothing is created next to it
        model = options.model;
      } else if (!modelPath && draft?.model && !draft.model.isDisposed()) {
        // a kept model without a path cannot be found again by its path
        model = draft.model;
        if (value != null) replaceModelValue(model, value);
      } else {
        model = resolveModel(monaco, value ?? draft?.value ?? defaultValue ?? '', true);
      }

      attachedPathRef.current = modelPath;

      editorRef.current = monaco.editor.create(
        containerRef.current,
        {
          automaticLayout: true,
          ...options,
          model,
        },
        overrideServices,
      );

      if (saveViewState) {
        const viewState = (model && viewStates.get(model)) || draft?.viewState;
        if (viewState) editorRef.current.restoreViewState(viewState);
      }

      monaco.editor.setTheme(theme);

      if (line !== undefined) {
        editorRef.current.revealLine(line);
      }

      setIsEditorReady(true);
      preventCreation.current = true;
    }
    // resolveModel reads the same props as this list
  }, [
    defaultValue,
    defaultLanguage,
    defaultPath,
    value,
    language,
    path,
    options,
    overrideServices,
    saveViewState,
    theme,
    line,
  ]);

  useEffect(() => {
    // when effects reconnect, this one can run before the editor has been
    // recreated; it runs again once `isEditorReady` has gone false and true
    if (isEditorReady && editorRef.current) {
      onMountRef.current(editorRef.current, monacoRef.current!);
    }
  }, [isEditorReady]);

  useEffect(() => {
    !isMonacoMounting && !isEditorReady && createEditor();
  }, [isMonacoMounting, isEditorReady, createEditor]);

  // onChange
  useEffect(() => {
    if (!isEditorReady || !onChange) return undefined;

    const subscription = editorRef.current?.onDidChangeModelContent((event) => {
      if (!preventTriggerChangeEvent.current) {
        onChange(editorRef.current!.getValue(), event);
      }
    });

    return () => subscription?.dispose();
  }, [isEditorReady, onChange]);

  // onValidate
  useEffect(() => {
    if (!isEditorReady) return undefined;

    const changeMarkersListener = monacoRef.current!.editor.onDidChangeMarkers((uris) => {
      const editorUri = editorRef.current?.getModel()?.uri;

      if (editorUri) {
        // the whole uri: two models can share a path under different schemes
        const editorUriString = editorUri.toString();
        const currentEditorHasMarkerChanges = uris.some(
          (uri) => uri.toString() === editorUriString,
        );

        if (currentEditorHasMarkerChanges) {
          const markers = monacoRef.current!.editor.getModelMarkers({
            resource: editorUri,
          });
          onValidate?.(markers);
        }
      }
    });

    return () => changeMarkersListener?.dispose();
  }, [isEditorReady, onValidate]);

  /**
   * Runs on unmount, and whenever React disconnects the effects of a component
   * it keeps (`<Activity>` hide, Fast Refresh). The two cannot be told apart
   * here, so the editor always goes, and what the user had is kept in a draft
   * for the editor that a reconnect creates. Reads props through `latestRef`:
   * this function is the one from the first render.
   */
  function disposeEditor() {
    const editor = editorRef.current!;
    const model = editor.getModel();
    const latest = latestRef.current;
    const viewState = latest.saveViewState ? editor.saveViewState() : null;
    const isAlive = !!model && !model.isDisposed();

    if (isAlive && viewState) viewStates.set(model, viewState);

    // The text is kept also when another editor still shows the model: that
    // editor may be going too (two editors under one `<Activity>`), and then
    // the model is gone by the time this one comes back.
    const value = isAlive && !latest.keepCurrentModel ? readModelValue(model) : undefined;

    // the editor goes first: only then can the model tell whether another
    // editor still shows it
    editor.dispose();

    const isDisposed = isAlive && !latest.keepCurrentModel && disposeModelIfUnused(model);

    draftRef.current = isAlive
      ? { path: attachedPathRef.current, value, model: isDisposed ? undefined : model, viewState }
      : null;

    editorRef.current = null;
    preventCreation.current = false;
    setIsEditorReady(false);
  }

  return (
    <MonacoContainer
      width={width}
      height={height}
      isEditorReady={isEditorReady}
      loading={loading}
      _ref={containerRef}
      className={className}
      wrapperProps={wrapperProps}
    />
  );
}

export default Editor;
