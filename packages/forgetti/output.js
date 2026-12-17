import { useCache } from 'forgetti/runtime';
import { useRef } from 'react';
import { useState } from 'react';

export function Greeting(props) {
  const $ = useCache(useRef, 4);
  const [count, setCount] = useState(0);
  const message = `${props.greeting}, ${props.receiver}!`;
  if (!Object.is($[0], message) || !Object.is($[1], setCount) || !Object.is($[2], count)) {
    $[3] = (
      <button type="button" title={message} onClick={() => setCount(count + 1)}>
        {message} ({count})
      </button>
    );
    $[0] = message;
    $[1] = setCount;
    $[2] = count;
  }
  return $[3];
}
