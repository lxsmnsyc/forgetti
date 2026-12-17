import { useState } from 'react';

export function Greeting(props) {
  const [count, setCount] = useState(0);
  const message = `${props.greeting}, ${props.receiver}!`;
  return (
    <button type="button" title={message} onClick={() => setCount(count + 1)}>
      {message} ({count})
    </button>
  );
}
