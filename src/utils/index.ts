import { type editor } from 'monaco-editor';
import { type Monaco } from '..';

type TextModel = editor.ITextModel;

/**
 * noop is a helper function that does nothing
 * @returns undefined
 */
function noop() {
  /** no-op */
}

/**
 * getOrCreateModel is a helper function that will return a model if it exists
 * or create a new model if it does not exist.
 * This is useful for when you want to create a model for a file that may or may not exist yet.
 * @param monaco The monaco instance
 * @param value The value of the model
 * @param language The language of the model
 * @param path The path of the model
 * @returns The model that was found or created
 */
function getOrCreateModel(monaco: Monaco, value: string, language: string, path: string) {
  return getModel(monaco, path) || createModel(monaco, value, language, path);
}

/**
 * getModel is a helper function that will return a model if it exists
 * or return null if it does not exist.
 * An empty path never matches: `Uri.parse('')` is `file:///`, and a model that
 * happens to live there belongs to somebody else.
 * @param monaco The monaco instance
 * @param path The path of the model
 * @returns The model that was found or null
 */
function getModel(monaco: Monaco, path: string) {
  return path ? monaco.editor.getModel(createModelUri(monaco, path)) : null;
}

/**
 * createModel is a helper function that will create a new model
 * @param monaco The monaco instance
 * @param value The value of the model
 * @param language The language of the model
 * @param path The path of the model
 * @returns The model that was created
 */
function createModel(monaco: Monaco, value: string, language?: string, path?: string) {
  return monaco.editor.createModel(
    value,
    language,
    path ? createModelUri(monaco, path) : undefined,
  );
}

/**
 * createModelUri is a helper function that will create a new model uri
 * @param monaco The monaco instance
 * @param path The path of the model
 * @returns The model uri that was created
 */
function createModelUri(monaco: Monaco, path: string) {
  return monaco.Uri.parse(path);
}

/**
 * Disposes a model unless an editor still shows it. Call it after the editor
 * that showed the model has been disposed: a second editor on the same model
 * (two components on one path, an Editor and a DiffEditor) then keeps it alive,
 * and the last one to go disposes it.
 * @param model The model to release
 * @returns true when the model was disposed
 */
function disposeModelIfUnused(model: TextModel | null | undefined) {
  if (!model || model.isDisposed() || model.isAttachedToEditor()) return false;

  model.dispose();

  return true;
}

/**
 * The text of a model, or undefined when it cannot be read: monaco refuses to
 * build the string of a model that is too large, and a cleanup must not throw
 * @param model The model to read
 * @returns The text, or undefined
 */
function readModelValue(model: TextModel) {
  try {
    return model.getValue();
  } catch {
    return undefined;
  }
}

/**
 * Replaces the whole text of a model as one undoable edit, so the model's undo
 * history survives (unlike `setValue`, which resets it). Does nothing when the
 * text is already the same.
 * @param model The model to write to
 * @param value The new text
 */
function replaceModelValue(model: TextModel, value: string) {
  if (model.getValue() === value) return;

  model.pushEditOperations(
    [],
    [{ range: model.getFullModelRange(), text: value, forceMoveMarkers: true }],
    () => null,
  );
  model.pushStackElement();
}

export {
  noop,
  getModel,
  getOrCreateModel,
  disposeModelIfUnused,
  readModelValue,
  replaceModelValue,
};
