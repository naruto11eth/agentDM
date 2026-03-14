import React, { useEffect, useRef, useState } from 'react';
import { AppState, StyleSheet, Text, View } from 'react-native';

interface Props {
  messageId: string;
  onChunk: (handler: (content: string) => void) => (() => void);
}

export function StreamingBubble({ messageId, onChunk }: Props) {
  const chunksRef = useRef<string[]>([]);
  const displayRef = useRef('');
  const [displayText, setDisplayText] = useState('');
  const rafId = useRef<number | null>(null);
  const cancelledRef = useRef(false);

  useEffect(() => {
    cancelledRef.current = false;
    chunksRef.current = [];
    displayRef.current = '';
    setDisplayText('');

    const unsub = onChunk((content: string) => {
      chunksRef.current.push(content);

      if (rafId.current === null) {
        rafId.current = requestAnimationFrame(() => {
          rafId.current = null;
          if (cancelledRef.current) return;
          displayRef.current += chunksRef.current.join('');
          chunksRef.current = [];
          setDisplayText(displayRef.current);
        });
      }
    });

    // Flush on app background to prevent jarring text jump on foreground
    const appStateSub = AppState.addEventListener('change', (nextState) => {
      if (nextState !== 'active' && chunksRef.current.length > 0) {
        displayRef.current += chunksRef.current.join('');
        chunksRef.current = [];
        if (!cancelledRef.current) {
          setDisplayText(displayRef.current);
        }
      }
    });

    return () => {
      cancelledRef.current = true;
      unsub();
      appStateSub.remove();
      if (rafId.current !== null) cancelAnimationFrame(rafId.current);
    };
  }, [messageId, onChunk]);

  return (
    <View style={styles.container}>
      <View style={styles.bubble}>
        <Text style={styles.text} selectable>
          {displayText}
          <Text style={styles.cursor}>|</Text>
        </Text>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    paddingHorizontal: 12,
    paddingVertical: 4,
    alignItems: 'flex-start',
  },
  bubble: {
    maxWidth: '80%',
    paddingHorizontal: 14,
    paddingVertical: 10,
    borderRadius: 18,
    borderBottomLeftRadius: 4,
    backgroundColor: '#E9E9EB',
  },
  text: {
    fontSize: 16,
    lineHeight: 22,
    color: '#000000',
  },
  cursor: {
    color: '#007AFF',
    fontWeight: '300',
  },
});
