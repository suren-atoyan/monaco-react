import React, { useState, useRef, useCallback, useEffect, type ReactElement } from 'react';
import loader from '@monaco-editor/loader';
import { type editor } from 'monaco-editor';

import MonacoContainer from '../MonacoContainer';
import useMount from '../hooks/useMount';
import useUpdate from '../hooks/useUpdate';
import {
  noop,
  getModel,
  getOrCreateModel,
  disposeModelIfUnused,
  readModelValue,
  replaceModelValue,
} from '../utils';
import { type DiffEditorProps, type MonacoDiffEditor } from './types';
import { type Monaco } from '..';

/**
 * What one side leaves behind when React disconnects the effects without
 * unmounting the component (`<Activity>` hide, Fast Refresh, a boundary that
 * suspends again in StrictMode). `prop` is the `original` / `modified` prop as
 * it was then: what the user typed is restored only if the prop has not changed
 * since, otherwise the prop wins.
 */
type SideDraft = {
  /** the path the model was resolved from */
  path: string;
  prop: string | undefined;
  /** the text, unless the model was to be kept anyway (or is too large to read) */
  value?: string;
  /** the model, when it outlived the editor: kept, or still shown by another editor */
  model?: editor.ITextModel;
};

type Draft = {
  original: SideDraft | null;
  modified: SideDraft | null;
  viewState: editor.IDiffEditorViewState | null;
};

function DiffEditor({
  original,
  modified,
  language,
  originalLanguage,
  modifiedLanguage,
  originalModelPath,
  modifiedModelPath,
  keepCurrentOriginalModel = false,
  keepCurrentModifiedModel = false,
  theme = 'light',
  loading = 'Loading...',
  options = {},
  height = '100%',
  width = '100%',
  className,
  wrapperProps = {},
  beforeMount = noop,
  onMount = noop,
}: DiffEditorProps): ReactElement {
  const [isEditorReady, setIsEditorReady] = useState(false);
  const [isMonacoMounting, setIsMonacoMounting] = useState(true);
  const editorRef = useRef<MonacoDiffEditor | null>(null);
  const monacoRef = useRef<Monaco | null>(null);
  const containerRef = useRef<HTMLDivElement | null>(null);
  const onMountRef = useRef(onMount);
  const beforeMountRef = useRef(beforeMount);
  const preventCreation = useRef(false);
  const draftRef = useRef<Draft | null>(null);
  // the paths the attached models were resolved from
  const attachedPathsRef = useRef({ original: originalModelPath, modified: modifiedModelPath });
  // the props as of the last commit, for code that runs later than the render
  // that created it: the unmount cleanup, above all
  const latestRef = useRef({
    original,
    modified,
    keepCurrentOriginalModel,
    keepCurrentModifiedModel,
  });

  // must stay the first effect: the effects below read these refs
  useEffect(() => {
    onMountRef.current = onMount;
    beforeMountRef.current = beforeMount;
    latestRef.current = {
      original,
      modified,
      keepCurrentOriginalModel,
      keepCurrentModifiedModel,
    };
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
      const diffEditor = editorRef.current;
      const monaco = monacoRef.current;
      // no editor while effects are disconnected: creating a model here would orphan it
      if (!diffEditor || !monaco) return;

      const current = diffEditor.getModel();
      const attached = attachedPathsRef.current;

      // a side whose path did not change keeps its model: resolving it again
      // would create a new model for a side that has no path
      const originalModel =
        current && attached.original === originalModelPath
          ? current.original
          : getOrCreateModel(
              monaco,
              original ?? '',
              originalLanguage || language || 'text',
              originalModelPath || '',
            );

      const modifiedModel =
        current && attached.modified === modifiedModelPath
          ? current.modified
          : getOrCreateModel(
              monaco,
              modified ?? '',
              modifiedLanguage || language || 'text',
              modifiedModelPath || '',
            );

      attachedPathsRef.current = { original: originalModelPath, modified: modifiedModelPath };

      if (originalModel !== current?.original || modifiedModel !== current?.modified) {
        // the pair is set on the diff editor itself: setting a model on one of
        // its panes changes what the pane shows but not what is compared
        diffEditor.setModel({ original: originalModel, modified: modifiedModel });
      }
    },
    [originalModelPath, modifiedModelPath],
    isEditorReady,
  );

  useUpdate(
    () => {
      const modifiedEditor = editorRef.current?.getModifiedEditor();
      const model = modifiedEditor?.getModel();
      if (!modifiedEditor || !model) return;

      const value = modified ?? '';
      if (value === model.getValue()) return;

      if (modifiedEditor.getOption(monacoRef.current!.editor.EditorOption.readOnly)) {
        modifiedEditor.setValue(value);
      } else {
        modifiedEditor.executeEdits('', [
          {
            range: model.getFullModelRange(),
            text: value,
            forceMoveMarkers: true,
          },
        ]);

        modifiedEditor.pushUndoStop();
      }
    },
    [modified],
    isEditorReady,
  );

  useUpdate(
    () => {
      const model = editorRef.current?.getModel()?.original;
      const value = original ?? '';

      if (model && value !== model.getValue()) model.setValue(value);
    },
    [original],
    isEditorReady,
  );

  useUpdate(
    () => {
      const models = editorRef.current?.getModel();
      const monaco = monacoRef.current;
      if (!models || !monaco) return;

      monaco.editor.setModelLanguage(models.original, originalLanguage || language || 'text');
      monaco.editor.setModelLanguage(models.modified, modifiedLanguage || language || 'text');
    },
    [language, originalLanguage, modifiedLanguage],
    isEditorReady,
  );

  useUpdate(
    () => {
      monacoRef.current?.editor.setTheme(theme);
    },
    [theme],
    isEditorReady,
  );

  useUpdate(
    () => {
      editorRef.current?.updateOptions(options);
    },
    [options],
    isEditorReady,
  );

  const createEditor = useCallback(() => {
    if (preventCreation.current || !containerRef.current || !monacoRef.current) return;

    const monaco = monacoRef.current;

    // before anything is created, as in Editor
    beforeMountRef.current(monaco);

    const draft = draftRef.current;
    draftRef.current = null;

    const originalModel = resolveModel(
      monaco,
      original,
      originalLanguage || language || 'text',
      originalModelPath || '',
      draft?.original,
    );

    const modifiedModel = resolveModel(
      monaco,
      modified,
      modifiedLanguage || language || 'text',
      modifiedModelPath || '',
      draft?.modified,
    );

    const diffEditor = monaco.editor.createDiffEditor(containerRef.current, {
      automaticLayout: true,
      ...options,
    });

    diffEditor.setModel({ original: originalModel, modified: modifiedModel });

    // a view state belongs to the pair it was saved for
    if (
      draft?.viewState &&
      draft.original?.path === (originalModelPath || '') &&
      draft.modified?.path === (modifiedModelPath || '')
    ) {
      diffEditor.restoreViewState(draft.viewState);
    }

    editorRef.current = diffEditor;
    attachedPathsRef.current = { original: originalModelPath, modified: modifiedModelPath };

    monaco.editor.setTheme(theme);

    setIsEditorReady(true);
    preventCreation.current = true;
  }, [
    language,
    modified,
    modifiedLanguage,
    original,
    originalLanguage,
    originalModelPath,
    modifiedModelPath,
    options,
    theme,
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

  /**
   * Runs on unmount, and whenever React disconnects the effects of a component
   * it keeps (`<Activity>` hide, Fast Refresh). The two cannot be told apart
   * here, so the editor always goes, and what the user had is kept in a draft
   * for the editor that a reconnect creates. Reads props through `latestRef`:
   * this function is the one from the first render.
   */
  function disposeEditor() {
    const diffEditor = editorRef.current!;
    const models = diffEditor.getModel();
    const latest = latestRef.current;
    const attached = attachedPathsRef.current;
    const viewState = diffEditor.saveViewState();
    // one model on both sides is kept if either side asks for it
    const isOneModel = !!models && models.original === models.modified;
    const keepOriginal =
      latest.keepCurrentOriginalModel || (isOneModel && latest.keepCurrentModifiedModel);
    const keepModified =
      latest.keepCurrentModifiedModel || (isOneModel && latest.keepCurrentOriginalModel);

    // read while the editor is alive; a model that is to be kept needs no text
    const originalValue = keepOriginal ? undefined : readValue(models?.original);
    const modifiedValue = keepModified ? undefined : readValue(models?.modified);

    // the editor goes first: Monaco throws when a model is disposed under a
    // live diff editor, and only now can a model tell whether another editor shows it
    diffEditor.dispose();

    draftRef.current = {
      original: releaseModel(
        models?.original,
        keepOriginal,
        attached.original || '',
        latest.original,
        originalValue,
      ),
      modified: releaseModel(
        models?.modified,
        keepModified,
        attached.modified || '',
        latest.modified,
        modifiedValue,
      ),
      viewState,
    };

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

/**
 * The model for one side when the editor is created. A model that already
 * exists is reused as it is: there is no `onChange` here, so what the user
 * typed into a kept model is not something a prop could know about. The one
 * exception is a reconnect after which the prop is no longer what it was when
 * the editor went away: then the prop wins. A new model starts from the draft
 * of the same side when the prop did not change meanwhile, else from the prop.
 */
function resolveModel(
  monaco: Monaco,
  prop: string | undefined,
  language: string,
  path: string,
  draft: SideDraft | null | undefined,
) {
  const sideDraft = draft && draft.path === path ? draft : null;
  // a kept model without a path cannot be found again by its path
  const draftModel =
    !path && sideDraft?.model && !sideDraft.model.isDisposed() ? sideDraft.model : null;
  const existingModel = getModel(monaco, path) || draftModel;

  if (existingModel) {
    if (sideDraft && sideDraft.prop !== prop) replaceModelValue(existingModel, prop ?? '');

    return existingModel;
  }

  const value =
    sideDraft && sideDraft.prop === prop && sideDraft.value !== undefined
      ? sideDraft.value
      : (prop ?? '');

  return getOrCreateModel(monaco, value, language, path);
}

function readValue(model: editor.ITextModel | undefined) {
  return model && !model.isDisposed() ? readModelValue(model) : undefined;
}

/**
 * Disposes one side's model unless it is to be kept or is still shown by
 * another editor.
 * @returns what a reconnect needs to continue with this side
 */
function releaseModel(
  model: editor.ITextModel | undefined,
  keep: boolean,
  path: string,
  prop: string | undefined,
  value: string | undefined,
): SideDraft | null {
  if (!model || model.isDisposed()) return null;

  const isDisposed = !keep && disposeModelIfUnused(model);

  return { path, prop, value, model: isDisposed ? undefined : model };
}

export default DiffEditor;
