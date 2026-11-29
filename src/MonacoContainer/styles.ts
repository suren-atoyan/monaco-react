import { type CSSProperties } from 'react';

const styles: Record<string, CSSProperties> = {
  wrapper: {
    display: 'flex',
    position: 'relative',
    textAlign: 'initial',
  },
  // `contain: inline-size`: the width of the editor (monaco sets it in pixels)
  // is not a part of the intrinsic width of the container, so a flex or grid
  // item that holds the editor can shrink again (#749, #346, #285). Browsers
  // without it (before 2022) behave as they did.
  fullWidth: {
    width: '100%',
    contain: 'inline-size',
  },
  // While monaco loads, the container is invisible and out of the flow, but it
  // has the size of the wrapper: monaco is created in it before it is shown,
  // and an editor created in a `display: none` container measures nothing
  // (the original pane of a DiffEditor then never wraps, #671).
  hidden: {
    position: 'absolute',
    top: 0,
    right: 0,
    bottom: 0,
    left: 0,
    visibility: 'hidden',
  },
};

export default styles;
