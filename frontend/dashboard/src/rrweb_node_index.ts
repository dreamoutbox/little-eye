const MAX_LABEL_LENGTH = 48;
const MAX_ANCESTOR_HOPS = 6;

const INTERACTIVE_TAGS = new Set([
  'button',
  'a',
  'input',
  'select',
  'textarea',
  'label',
  'summary',
]);

const TEXT_LABEL_TAGS = new Set(['button', 'a', 'label', 'summary', 'h1', 'h2', 'h3']);

interface IndexedNode {
  id: number;
  tagName: string;
  attributes: Record<string, string>;
  textContent: string;
  parentId: number | null;
  childIds: number[];
}

/**
 * Lightweight DOM mirror built incrementally from `rrweb` full snapshots and mutation events
 * so mouse clicks and input changes can be labeled with readable element descriptions.
 *
 * @example
 * ```ts
 * const index = new RrwebNodeIndex();
 * index.ingestFullSnapshot(snapshotNode);
 * const label = index.describeNode(targetId); // e.g. 'button "Add Todo"'
 * ```
 */
export class RrwebNodeIndex {
  private readonly nodes = new Map<number, IndexedNode>();

  /**
   * Indexes a full DOM snapshot tree rooted at `rootNode`.
   *
   * @param rootNode - Serialized `rrweb` snapshot root node.
   */
  public ingestFullSnapshot(rootNode: unknown): void {
    this.nodes.clear();
    this.registerSubtree(rootNode, null);
  }

  /**
   * Applies incremental mutation records (`adds`, `texts`, `attributes`) to the index.
   *
   * @param mutationData - `data` object from an `rrweb` mutation event (`source === 0`).
   */
  public ingestMutation(mutationData: Record<string, unknown>): void {
    if (Array.isArray(mutationData.adds)) {
      for (const addition of mutationData.adds) {
        if (!isRecord(addition)) {
          continue;
        }
        const parentId = typeof addition.parentId === 'number' ? addition.parentId : null;
        this.registerSubtree(addition.node, parentId);
      }
    }

    if (Array.isArray(mutationData.texts)) {
      for (const textUpdate of mutationData.texts) {
        if (!isRecord(textUpdate)) {
          continue;
        }
        const nodeId = typeof textUpdate.id === 'number' ? textUpdate.id : null;
        const value = typeof textUpdate.value === 'string' ? textUpdate.value : '';
        if (nodeId === null) {
          continue;
        }
        const existing = this.nodes.get(nodeId);
        if (existing) {
          existing.textContent = value;
        }
      }
    }

    if (Array.isArray(mutationData.attributes)) {
      for (const attrUpdate of mutationData.attributes) {
        this.applyAttributeUpdate(attrUpdate);
      }
    }
  }

  /**
   * Resolves a human-readable element descriptor for `nodeId`, walking up to the nearest
   * interactive ancestor when the user interacted with a nested icon or text wrapper.
   *
   * @param nodeId - Original `rrweb` node identifier from an interaction event.
   * @returns Descriptor string such as `button "Add Todo"` or `input[placeholder="..."]`.
   */
  public describeNode(nodeId: number): string {
    const startNode = this.nodes.get(nodeId);
    if (!startNode) {
      return `element #${nodeId}`;
    }

    const targetNode = this.findPreferredTarget(startNode);
    return this.formatDescriptor(targetNode);
  }

  /**
   * Returns the lowercase `type` attribute of an element if indexed (e.g. `checkbox`, `password`).
   *
   * @param nodeId - Original `rrweb` node identifier.
   * @returns Lowercase input type attribute, or `null` if unavailable.
   */
  public getInputType(nodeId: number): string | null {
    const node = this.nodes.get(nodeId);
    if (!node) {
      return null;
    }
    const rawType = node.attributes.type;
    return typeof rawType === 'string' ? rawType.toLowerCase() : null;
  }

  private registerSubtree(candidate: unknown, parentId: number | null): void {
    if (!isRecord(candidate) || typeof candidate.id !== 'number') {
      return;
    }

    const tagName =
      typeof candidate.tagName === 'string' ? candidate.tagName.toLowerCase() : '';
    const attributes = extractStringAttributes(candidate.attributes);
    const textContent =
      typeof candidate.textContent === 'string' ? candidate.textContent : '';
    const childIds: number[] = [];

    const entry: IndexedNode = {
      id: candidate.id,
      tagName,
      attributes,
      textContent,
      parentId,
      childIds,
    };
    this.nodes.set(entry.id, entry);

    if (parentId !== null) {
      const parent = this.nodes.get(parentId);
      if (parent && !parent.childIds.includes(entry.id)) {
        parent.childIds.push(entry.id);
      }
    }

    if (Array.isArray(candidate.childNodes)) {
      for (const child of candidate.childNodes) {
        if (isRecord(child) && typeof child.id === 'number') {
          childIds.push(child.id);
        }
        this.registerSubtree(child, entry.id);
      }
    }
  }

  private applyAttributeUpdate(candidate: unknown): void {
    if (!isRecord(candidate) || typeof candidate.id !== 'number') {
      return;
    }
    const existing = this.nodes.get(candidate.id);
    if (!existing || !isRecord(candidate.attributes)) {
      return;
    }

    for (const [key, value] of Object.entries(candidate.attributes)) {
      if (value === null) {
        delete existing.attributes[key];
      } else if (typeof value === 'string') {
        existing.attributes[key] = value;
      }
    }
  }

  private findPreferredTarget(startNode: IndexedNode): IndexedNode {
    if (INTERACTIVE_TAGS.has(startNode.tagName)) {
      return startNode;
    }

    let cursor: IndexedNode | undefined = startNode;
    for (let hop = 0; hop < MAX_ANCESTOR_HOPS; hop += 1) {
      if (!cursor || cursor.parentId === null) {
        break;
      }
      const parent = this.nodes.get(cursor.parentId);
      if (!parent) {
        break;
      }
      if (INTERACTIVE_TAGS.has(parent.tagName)) {
        return parent;
      }
      cursor = parent;
    }
    return startNode;
  }

  private formatDescriptor(node: IndexedNode): string {
    const tag = node.tagName || 'element';
    const ariaLabel = normalizeWhitespace(node.attributes['aria-label']);
    if (ariaLabel) {
      return `${tag} "${truncateText(ariaLabel)}"`;
    }

    if (TEXT_LABEL_TAGS.has(tag)) {
      const visibleText = normalizeWhitespace(this.collectSubtreeText(node.id, 0));
      if (visibleText) {
        return `${tag} "${truncateText(visibleText)}"`;
      }
    }

    const placeholder = normalizeWhitespace(node.attributes.placeholder);
    if (placeholder) {
      return `${tag}[placeholder="${truncateText(placeholder)}"]`;
    }

    const elementId = normalizeWhitespace(node.attributes.id);
    if (elementId) {
      return `${tag}#${elementId}`;
    }

    const nameAttr = normalizeWhitespace(node.attributes.name);
    if (nameAttr) {
      return `${tag}[name="${truncateText(nameAttr)}"]`;
    }

    const typeAttr = normalizeWhitespace(node.attributes.type);
    if (tag === 'input' && typeAttr) {
      return `input[type="${typeAttr}"]`;
    }

    const titleAttr = normalizeWhitespace(node.attributes.title);
    if (titleAttr) {
      return `${tag}[title="${truncateText(titleAttr)}"]`;
    }

    const fallbackText = normalizeWhitespace(this.collectSubtreeText(node.id, 0));
    if (fallbackText) {
      return `${tag} "${truncateText(fallbackText)}"`;
    }

    return tag;
  }

  private collectSubtreeText(nodeId: number, depth: number): string {
    if (depth > 4) {
      return '';
    }
    const node = this.nodes.get(nodeId);
    if (!node) {
      return '';
    }
    if (node.textContent.trim().length > 0 && node.childIds.length === 0) {
      return node.textContent;
    }

    const parts: string[] = [];
    if (node.textContent.trim().length > 0) {
      parts.push(node.textContent);
    }
    for (const childId of node.childIds) {
      const childText = this.collectSubtreeText(childId, depth + 1);
      if (childText) {
        parts.push(childText);
      }
    }
    return parts.join(' ');
  }
}

function extractStringAttributes(raw: unknown): Record<string, string> {
  const result: Record<string, string> = {};
  if (!isRecord(raw)) {
    return result;
  }
  for (const [key, value] of Object.entries(raw)) {
    if (typeof value === 'string') {
      result[key] = value;
    }
  }
  return result;
}

function normalizeWhitespace(value: string | undefined): string {
  if (!value) {
    return '';
  }
  return value.replace(/\s+/g, ' ').trim();
}

function truncateText(value: string): string {
  if (value.length <= MAX_LABEL_LENGTH) {
    return value;
  }
  return `${value.slice(0, MAX_LABEL_LENGTH - 3)}...`;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null;
}
