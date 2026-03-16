import { randomUUID } from 'expo-crypto';
import * as db from './db';
import type { Agent, Conversation, Message } from './types';

export function seedDemoData(): void {
  const existing = db.getAgents();
  if (existing.length > 1) return; // Already seeded

  const now = Date.now();
  const hour = 60 * 60 * 1000;
  const min = 60 * 1000;

  // --- Agents ---
  const claude: Agent = {
    id: randomUUID(),
    name: 'Claude',
    server_url: 'ws://localhost:8000/ws',
    provider: 'anthropic',
    model: 'claude-sonnet-4-20250514',
    base_url: null,
    created_at: now - 7 * 24 * hour,
  };

  const gpt: Agent = {
    id: randomUUID(),
    name: 'GPT-4o',
    server_url: 'ws://localhost:8000/ws',
    provider: 'openai',
    model: 'gpt-4o',
    base_url: null,
    created_at: now - 5 * 24 * hour,
  };

  const deepseek: Agent = {
    id: randomUUID(),
    name: 'DeepSeek',
    server_url: 'ws://localhost:8000/ws',
    provider: 'custom',
    model: 'deepseek-chat',
    base_url: 'https://api.deepseek.com/v1',
    created_at: now - 3 * 24 * hour,
  };

  const ollama: Agent = {
    id: randomUUID(),
    name: 'Llama Local',
    server_url: 'ws://localhost:8000/ws',
    provider: 'ollama',
    model: 'llama3.2',
    base_url: 'http://localhost:11434',
    created_at: now - 2 * 24 * hour,
  };

  [claude, gpt, deepseek, ollama].forEach((a) => db.insertAgent(a));

  // --- Conversations with messages ---

  // 1. Claude — Solidity audit conversation
  const conv1: Conversation = {
    id: randomUUID(),
    agent_id: claude.id,
    title: 'Audit my staking contract',
    created_at: now - 2 * hour,
    updated_at: now - 45 * min,
    last_message_preview: 'The reentrancy guard looks solid. Two more things...',
  };
  db.insertConversation(conv1);
  seedMessages(conv1.id, now - 2 * hour, [
    { role: 'user', content: 'Can you audit this staking contract? I want to make sure there are no reentrancy issues before deploying to mainnet.' },
    { role: 'assistant', content: "I'd be happy to audit your staking contract. Please share the Solidity code and I'll review it for:\n\n1. **Reentrancy vulnerabilities** — CEI pattern compliance\n2. **Access control** — proper role restrictions\n3. **Integer overflow** — safe math usage\n4. **Flash loan vectors**\n\nPaste the contract when you're ready." },
    { role: 'user', content: 'Here\'s the main staking function:\n\n```solidity\nfunction stake(uint256 amount) external {\n    require(amount > 0, "Cannot stake 0");\n    stakingToken.transferFrom(msg.sender, address(this), amount);\n    balances[msg.sender] += amount;\n    totalStaked += amount;\n    emit Staked(msg.sender, amount);\n}\n```' },
    { role: 'assistant', content: "Good start. The `stake()` function follows CEI pattern correctly — state changes happen after the external call, but since `transferFrom` is the *incoming* transfer, reentrancy risk is low here.\n\nHowever, I'd recommend:\n\n```solidity\nfunction stake(uint256 amount) external nonReentrant {\n    if (amount == 0) revert ZeroAmount();\n    balances[msg.sender] += amount;\n    totalStaked += amount;\n    stakingToken.transferFrom(msg.sender, address(this), amount);\n    emit Staked(msg.sender, amount);\n}\n```\n\n**Changes:**\n- Custom error instead of require string (gas savings)\n- `nonReentrant` modifier as defense in depth\n- State updates *before* external call (strict CEI)\n\nCan you share the `withdraw()` function? That's where reentrancy is most dangerous." },
    { role: 'user', content: 'Good catches. Here\'s withdraw:\n\n```solidity\nfunction withdraw(uint256 amount) external {\n    require(balances[msg.sender] >= amount);\n    stakingToken.transfer(msg.sender, amount);\n    balances[msg.sender] -= amount;\n    totalStaked -= amount;\n}\n```' },
    { role: 'assistant', content: "The reentrancy guard looks solid. Two more things I'd flag:\n\n1. **Missing event** — no `Withdrawn` event emitted\n2. **CEI violation** — `transfer` happens before state update. Fix:\n\n```solidity\nfunction withdraw(uint256 amount) external nonReentrant {\n    if (balances[msg.sender] < amount) revert InsufficientBalance();\n    balances[msg.sender] -= amount;\n    totalStaked -= amount;\n    emit Withdrawn(msg.sender, amount);\n    stakingToken.transfer(msg.sender, amount);\n}\n```" },
  ]);

  // 2. GPT-4o — React Native help
  const conv2: Conversation = {
    id: randomUUID(),
    agent_id: gpt.id,
    title: 'FlashList performance tuning',
    created_at: now - 5 * hour,
    updated_at: now - 3 * hour,
    last_message_preview: 'For streaming text, render the active message outside...',
  };
  db.insertConversation(conv2);
  seedMessages(conv2.id, now - 5 * hour, [
    { role: 'user', content: 'My FlashList is dropping frames when I have 500+ messages in a chat. Any tips for optimizing?' },
    { role: 'assistant', content: "Here are the key optimizations for FlashList in a chat app:\n\n1. **Use `React.memo`** on your message component with a custom comparator:\n```tsx\nexport const MessageBubble = memo(Inner, (prev, next) => {\n  return prev.id === next.id && prev.status === next.status;\n});\n```\n\n2. **Avoid inline styles** — use `StyleSheet.create` (cached)\n\n3. **Use `keyExtractor`** — always return a stable string ID\n\n4. **Set `drawDistance`** to control how far ahead FlashList renders\n\nWhat's your current `renderItem` look like?" },
    { role: 'user', content: 'What about streaming messages? Each token causes a rerender of the whole list.' },
    { role: 'assistant', content: "For streaming text, render the active message **outside** the FlashList as a fixed overlay at the bottom. Only insert into the list after `stream:end`.\n\nThis avoids FlashList recalculating layout on every token. Use `requestAnimationFrame` batching:\n\n```tsx\nconst chunksRef = useRef<string[]>([]);\nrafId.current = requestAnimationFrame(() => {\n  displayRef.current += chunksRef.current.join('');\n  chunksRef.current = [];\n  setDisplayText(displayRef.current);\n});\n```\n\nThis gives you ~60fps updates instead of 100+ rerenders per second." },
  ]);

  // 3. DeepSeek — Python data pipeline
  const conv3: Conversation = {
    id: randomUUID(),
    agent_id: deepseek.id,
    title: 'Async data pipeline design',
    created_at: now - 24 * hour,
    updated_at: now - 20 * hour,
    last_message_preview: 'Use asyncio.TaskGroup for structured concurrency...',
  };
  db.insertConversation(conv3);
  seedMessages(conv3.id, now - 24 * hour, [
    { role: 'user', content: 'I need to build a data pipeline that fetches from 5 APIs concurrently, transforms the data, then writes to PostgreSQL. What pattern should I use in Python?' },
    { role: 'assistant', content: "Use `asyncio.TaskGroup` for structured concurrency with `aiohttp` for fetching:\n\n```python\nasync def pipeline():\n    async with aiohttp.ClientSession() as session:\n        async with asyncio.TaskGroup() as tg:\n            tasks = [\n                tg.create_task(fetch_api(session, url))\n                for url in API_URLS\n            ]\n\n    results = [t.result() for t in tasks]\n    transformed = [transform(r) for r in results]\n\n    async with async_session() as db:\n        db.add_all(transformed)\n        await db.commit()\n```\n\n**Key decisions:**\n- `TaskGroup` over `gather` — better error handling, cancels siblings on failure\n- Single `aiohttp.ClientSession` — connection pooling\n- Batch insert via SQLAlchemy — one transaction, not N inserts" },
  ]);

  // 4. Llama Local — quick question
  const conv4: Conversation = {
    id: randomUUID(),
    agent_id: ollama.id,
    title: 'Regex for email validation',
    created_at: now - 30 * min,
    updated_at: now - 25 * min,
    last_message_preview: 'Here\'s a practical email regex that covers 99% of...',
  };
  db.insertConversation(conv4);
  seedMessages(conv4.id, now - 30 * min, [
    { role: 'user', content: 'Give me a good email validation regex' },
    { role: 'assistant', content: "Here's a practical email regex that covers 99% of valid addresses:\n\n```\n^[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\\.[a-zA-Z]{2,}$\n```\n\nBut honestly, for production use `zod` or a proper validation library instead of regex. The full RFC 5322 spec is nearly impossible to match with regex alone." },
  ]);

  // 5. Claude — another conversation (architecture)
  const conv5: Conversation = {
    id: randomUUID(),
    agent_id: claude.id,
    title: 'MCP protocol design questions',
    created_at: now - 8 * hour,
    updated_at: now - 6 * hour,
    last_message_preview: 'For your use case, I\'d recommend Streamable HTTP...',
  };
  db.insertConversation(conv5);
  seedMessages(conv5.id, now - 8 * hour, [
    { role: 'user', content: 'What\'s the difference between MCP stdio and Streamable HTTP transport? When should I use each?' },
    { role: 'assistant', content: "**stdio transport:**\n- Server runs as a child process\n- Communication via stdin/stdout\n- Best for: local tools, development, single-user\n- Simplest to set up\n\n**Streamable HTTP transport:**\n- Server runs as a web service\n- Communication via HTTP POST + SSE\n- Best for: remote servers, multi-user, production\n- Supports authentication, load balancing\n\nFor your use case, I'd recommend Streamable HTTP since your mobile app connects to a remote server. stdio is great for local dev/testing but doesn't work across network boundaries." },
  ]);
}

function seedMessages(conversationId: string, startTime: number, messages: { role: string; content: string }[]): void {
  const min = 60 * 1000;
  messages.forEach((msg, i) => {
    const m: Message = {
      id: randomUUID(),
      conversation_id: conversationId,
      turn_id: null,
      role: msg.role as Message['role'],
      content: msg.content,
      status: 'complete',
      created_at: startTime + i * 2 * min,
      metadata: null,
    };
    db.insertMessage(m);
  });
}
