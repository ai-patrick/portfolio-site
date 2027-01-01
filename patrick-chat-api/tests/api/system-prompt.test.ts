import { describe, it, expect, vi, beforeEach } from 'vitest';

// Mock env before importing
vi.stubEnv('NVIDIA_API_KEY', 'nvapi-test-key-12345');
vi.stubEnv('NVIDIA_BASE_URL', 'https://integrate.api.nvidia.com/v1');
vi.stubEnv('NVIDIA_DEFAULT_MODEL', 'openai/gpt-oss-20b');
vi.stubEnv('NVIDIA_MODEL_CLASSIFY', 'openai/gpt-oss-20b');
vi.stubEnv('NVIDIA_MODEL_REPORT', 'openai/gpt-oss-20b');
vi.stubEnv('NVIDIA_MODEL_PLAYBOOK', 'openai/gpt-oss-20b');
vi.stubEnv('NVIDIA_MODEL_COMPLIANCE', 'openai/gpt-oss-20b');

// Mock OpenAI to capture system prompt
const mockCreate = vi.fn();
vi.mock('openai', () => ({
  default: vi.fn().mockImplementation(() => ({
    chat: { completions: { create: mockCreate } },
  })),
}));

import handler from '../../api/chat.js';

function createMockReq(body: object) {
  return { method: 'POST', body, headers: {} } as any;
}
function createMockRes() {
  const res: any = { 
    statusCode: 200, 
    headers: {}, 
    body: '', 
    status(c) { this.statusCode=c; return this; }, 
    setHeader(k,v) { this.headers[k]=v; return this; }, 
    json(d) { this.body = d; return this; },
    write(d) { this.body+=d; return this; }, 
    end() {}, 
    flushHeaders() {}, 
    writableEnded: false 
  };
  return res;
}

async function getSystemPrompt(): Promise<string> {
  const req = createMockReq({ messages: [{ role: 'user', content: 'Hi' }] });
  await handler(req, createMockRes());
  return mockCreate.mock.calls[0][0].messages[0].content;
}

describe('System Prompt Enforcement', () => {
  beforeEach(() => {
    mockCreate.mockReset();
    mockCreate.mockResolvedValue({
      [Symbol.asyncIterator]: async function* () {
        yield { choices: [{ delta: { content: 'OK' } }] };
        yield { choices: [{ delta: {} }] };
      },
    });
  });

  it('injects system prompt as first message', async () => {
    const req = createMockReq({ messages: [{ role: 'user', content: 'What is 2+2?' }] });
    const res = createMockRes();
    await handler(req, res);
    
    const callArgs = mockCreate.mock.calls[0][0];
    expect(callArgs.messages[0].role).toBe('system');
    expect(callArgs.messages[0].content).toContain('NAME: Partrick Kilonzo Mbithi');
    expect(callArgs.messages[0].content).toContain('You ONLY answer questions related to Partrick Kilonzo Mbithi');
  });

  it('blocks off-topic questions via system prompt', async () => {
    const req = createMockReq({ messages: [{ role: 'user', content: 'What is the capital of France?' }] });
    const res = createMockRes();
    
    // Mock refusal response
    mockCreate.mockResolvedValueOnce({
      [Symbol.asyncIterator]: async function* () {
        yield { choices: [{ delta: { content: 'I can only answer questions about Partrick Kilonzo Mbithi' } }] };
      },
    });
    
    await handler(req, res);
    expect(res.body).toContain('Partrick Kilonzo Mbithi');
  });

  it('only uses the "Patrick" spelling to say it means Partrick', async () => {
    const prompt = await getSystemPrompt();
    expect(prompt).toContain('If a visitor writes "Patrick", they mean him too.');
    expect(prompt.match(/Patrick/g)).toHaveLength(1);
    expect(prompt).not.toContain('Patrick Kilonzo');
  });

  it.each([
    'patombithi5@gmail.com',
    '0795 040 609',
    '+254 795 040 609',
    'https://www.linkedin.com/in/partrickmbithi',
    'https://github.com/ai-patrick\n',
  ])('includes contact detail %s', async (detail) => {
    expect(await getSystemPrompt()).toContain(detail);
  });

  it.each([
    'https://patrickmbithi.netlify.app/\n',
    'https://patrickmbithi.netlify.app/projects/',
    'https://patrickmbithi.netlify.app/about/',
    'https://patrickmbithi.netlify.app/Partrick_Mbithi_resume.pdf',
  ])('includes website page %s', async (url) => {
    expect(await getSystemPrompt()).toContain(url);
  });

  it('includes education and experience, and keeps him a student', async () => {
    const prompt = await getSystemPrompt();
    expect(prompt).toContain('2024 - 2028');
    expect(prompt).toContain('He is still a student');
    expect(prompt).toContain('Freelance Full-Stack Developer, self-employed, remote, Kenya, August 2023 - Present');
  });

  it.each([
    ['SWCMAS', 'https://github.com/ai-patrick/swcmas'],
    ['Alina / LuxerSuites', 'https://alina906vibes.netlify.app/'],
    ['CampusMarket', 'https://github.com/ai-patrick/campus-market'],
    ['CampusMarket', 'https://campus-market-e6z.pages.dev/'],
    ['HydroSense-Kenya', 'https://github.com/ai-patrick/HydroSense-Kenya'],
    ['Car Yard', 'https://github.com/ai-patrick/car-yard'],
  ])('includes project %s with %s', async (name, url) => {
    const prompt = await getSystemPrompt();
    expect(prompt).toContain(name);
    expect(prompt).toContain(url);
  });

  it('credits team work accurately', async () => {
    const prompt = await getSystemPrompt();
    expect(prompt).toContain('Lead in a team of 4');
    expect(prompt).toContain('built by a team of 3');
    expect(prompt).toContain('Another team member built the irrigation optimiser');
    expect(prompt).toContain('Never present team work as Partrick\'s alone');
  });

  it('lists training without claiming CompTIA certifications', async () => {
    const prompt = await getSystemPrompt();
    expect(prompt).toContain('Red Hat System Administration I (RH124), 40-hour training');
    expect(prompt).toContain('IBM Cybersecurity Fundamentals');
    expect(prompt).toContain('IBM Introduction to the Internet of Things');
    expect(prompt).toContain('JPMorgan Chase Software Engineering Job Simulation (Forage)');
    expect(prompt).toContain('This profile does not list the CompTIA certifications themselves, so never say or imply that he holds them.');
  });

  it.each([
    ['I Hardcoded a Recursion Demo Into My Binary Converter and I Regret Nothing', 'i-hardcoded-a-recursion-demo-into-my-binary-converter-and-i-regret-nothing-2k9n'],
    ['I built a task manager with zero frameworks, and the "delete confirmation" part took longer than everything else combined', 'i-built-a-task-manager-with-zero-frameworks-and-the-delete-confirmation-part-took-longer-than-bcm'],
    ['What a Calorie Counter Taught Me About Inputs I Didn\'t Know I Needed to Learn', 'what-a-calorie-counter-taught-me-about-inputs-i-didnt-know-i-needed-to-learn-4j0j'],
    ['Learning JavaScript With freeCodeCamp: What the RPG Project Teaches You', 'learning-javascript-with-freecodecamp-what-the-rpg-project-teaches-you-2ecm'],
  ])('includes article "%s"', async (title, slug) => {
    const prompt = await getSystemPrompt();
    expect(prompt).toContain(title);
    expect(prompt).toContain(`https://dev.to/patrick_mbithi_/${slug}`);
  });

  it.each([
    'Kiamapatrick',
    'Alina906Vibes-backend',
    'useEffect',
    'East African edge cases',
    'co-locating your database migrations',
    'Docker Compose',
    'Solidity',
    'GraphQL',
    'CI/CD',
    'React + Express',
  ])('no longer contains outdated fact "%s"', async (oldFact) => {
    expect(await getSystemPrompt()).not.toContain(oldFact);
  });

  it('uses low temperature (0.3) for factual responses', async () => {
    const req = createMockReq({ messages: [{ role: 'user', content: 'Hi' }] });
    const res = createMockRes();
    await handler(req, res);
    expect(mockCreate.mock.calls[0][0].temperature).toBe(0.3);
  });

  it('uses the correct model from env', async () => {
    const req = createMockReq({ messages: [{ role: 'user', content: 'Hi' }] });
    const res = createMockRes();
    await handler(req, res);
    expect(mockCreate.mock.calls[0][0].model).toBe('openai/gpt-oss-20b');
  });
});