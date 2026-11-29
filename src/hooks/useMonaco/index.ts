import { useState } from 'react';
import loader from '@monaco-editor/loader';

import useMount from '../useMount';
import { type Monaco } from '../..';

function useMonaco() {
  const [monaco, setMonaco] = useState<Monaco | null>(() => loader.__getMonacoInstance());

  useMount(() => {
    if (monaco) return undefined;

    const cancelable = loader.init();

    cancelable
      .then((monaco) => {
        setMonaco(monaco);
      })
      .catch(
        // unmounting before Monaco has loaded cancels the wait; that is not an error
        (error) =>
          error?.type !== 'cancelation' && console.error('Monaco initialization: error:', error),
      );

    return () => cancelable.cancel();
  });

  return monaco;
}

export default useMonaco;
