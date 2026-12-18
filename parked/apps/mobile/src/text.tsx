import { uiBlocksToText } from '@jarvos/schema';
import type { ReactNode } from 'react';
import { Text } from 'react-native';

/**
 * Zeigt Antworten lesbar ohne vollständigen Markdown-Renderer: UI-Bausteine erscheinen als
 * Text, Fettdruck wird fett, Überschriften- und Listenzeichen bleiben als Text stehen.
 */
export function RichText({ text }: { text: string }): ReactNode {
  return uiBlocksToText(text)
    .split(/(\*\*[^*]+\*\*)/g)
    .map((part, index) =>
      part.startsWith('**') && part.endsWith('**') && part.length > 4 ? (
        <Text key={index} style={{ fontWeight: '700' }}>
          {part.slice(2, -2)}
        </Text>
      ) : (
        part
      ),
    );
}
