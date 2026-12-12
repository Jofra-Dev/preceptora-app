// Perguntas de multipla escolha escritas junto com os guias embutidos (src/knowledge/pack). Servem para a trilha funcionar sem IA:
// a licao de uma estacao sorteia daqui, pelos guias que combinam com o assunto. A chave e o nome do arquivo do guia (sem .md).
// `en` e `pt` sao a explicacao mostrada depois de responder (a do idioma da pessoa; se for outro, em ingles).

export interface Q {
  q: string
  options: string[]
  answer: number // indice da opcao certa
  en: string
  pt: string
}

export const QUIZ: Record<string, Q[]> = {
  'stand-up': [
    {
      q: `Which sentence is best for a stand-up update about yesterday?`,
      options: [`Yesterday I have finished the login bug.`, `Yesterday I finished the login bug.`, `Yesterday I finish the login bug.`],
      answer: 1,
      en: `With "yesterday" use the simple past: "I finished".`,
      pt: `Com "yesterday", use o passado simples: "I finished".`,
    },
    {
      q: `You plan to work on payments today. Which sounds most natural?`,
      options: [`I will work on the payment retries.`, `I'm going to pick up the payment retries.`, `I am wanting to work on the payment retries.`],
      answer: 1,
      en: `For a plan, "I'm going to" sounds more natural than "I will", which can sound like a promise.`,
      pt: `Para um plano, "I'm going to" soa mais natural que "I will", que pode parecer uma promessa.`,
    },
    {
      q: `You cannot continue because you do not have the credentials. What do you say?`,
      options: [`I'm currently blocked on the staging credentials.`, `I'm blocking on the staging credentials.`, `I have a block of staging credentials.`],
      answer: 0,
      en: `We say "blocked on" something.`,
      pt: `Dizemos "blocked on" algo.`,
    },
    {
      q: `How do you say you have no problems?`,
      options: [`No blockers on my side.`, `I have no blocks in my side.`, `Nothing blocks me in this side.`],
      answer: 0,
      en: `"No blockers on my side." is the usual way to close a stand-up.`,
      pt: `"No blockers on my side." é a forma usual de fechar um stand-up.`,
    },
  ],
  'code-review': [
    {
      q: `You want to suggest a small, optional style change. Which prefix signals that?`,
      options: [`blocking:`, `nit:`, `question:`],
      answer: 1,
      en: `"nit:" marks a small point the author can ignore.`,
      pt: `"nit:" marca um ponto pequeno que o autor pode ignorar.`,
    },
    {
      q: `Which comment is the most polite way to ask for a test?`,
      options: [`You forgot to write the test again.`, `Could we add a test for this?`, `Add a test for this right now.`],
      answer: 1,
      en: `Prefer "we" and a question to "you" and an order.`,
      pt: `Prefira "we" e uma pergunta a "you" e uma ordem.`,
    },
    {
      q: `You disagree with a comment, politely. Which reply fits?`,
      options: [`I'd rather keep it as is because it only runs once, but I'm happy to change it.`, `No. This code is correct and I will not change it, so please just approve.`, `You are wrong about this, and I am not going to change anything in this code.`],
      answer: 0,
      en: `Give your reason and stay open to changing it.`,
      pt: `Dê o motivo e fique aberto a mudar.`,
    },
    {
      q: `Which word can sound dismissive in a review comment?`,
      options: [`simply`, `perhaps`, `thanks`],
      answer: 0,
      en: `"obviously", "just" and "simply" can sound dismissive.`,
      pt: `"obviously", "just" e "simply" podem soar desdenhosos.`,
    },
  ],
  'pull-request': [
    {
      q: `Which is the best title for a pull request?`,
      options: [`Added retry to payment client`, `Add retry to payment client`, `Adding retry to payment client`],
      answer: 1,
      en: `Start with a verb in the imperative: "Add", "Fix", "Remove".`,
      pt: `Comece com um verbo no imperativo: "Add", "Fix", "Remove".`,
    },
    {
      q: `Which sentence is correct about the purpose of a PR?`,
      options: [`This PR is for fix the bug.`, `This PR is here to fix the bug.`, `This PR to fix the bug is.`],
      answer: 1,
      en: `After "to" or "for" use the right form: "to fix" or "for fixing".`,
      pt: `Depois de "to" ou "for" use a forma certa: "to fix" ou "for fixing".`,
    },
    {
      q: `You want reviewers to look closely at one part. Which phrase fits?`,
      options: [`Please pay close attention to the error handling.`, `Please make attention to the error handling.`, `Please do attention to the error handling.`],
      answer: 0,
      en: `The expression is "pay attention to".`,
      pt: `A expressão é "pay attention to".`,
    },
    {
      q: `Which section of a description tells reviewers how to check your work?`,
      options: [`Why it matters`, `How to test the change`, `Notes and risks`],
      answer: 1,
      en: `"How to test" lists the steps, or says it is covered by tests.`,
      pt: `"How to test" lista os passos, ou diz que há testes cobrindo.`,
    },
  ],
  'bug-report': [
    {
      q: `Which summary is the clearest?`,
      options: [`Something is broken in the checkout page and it does not work well.`, `Checkout fails with a 500 when the cart has more than 20 items.`, `The checkout page is not working for me today and it is very annoying.`],
      answer: 1,
      en: `Say what you did, what you expected and what happened.`,
      pt: `Diga o que você fez, o que esperava e o que aconteceu.`,
    },
    {
      q: `The problem appears only sometimes. Which word fits? "It is an ___ bug."`,
      options: [`intermittent`, `consistent`, `permanent`],
      answer: 0,
      en: `"Intermittent" (or "flaky") describes something that happens only sometimes.`,
      pt: `"Intermittent" (ou "flaky") descreve algo que só acontece às vezes.`,
    },
    {
      q: `You went back to an older version and the bug disappeared. What can you say?`,
      options: [`It looks like a regression.`, `It looks like a regress.`, `It looks like a recession.`],
      answer: 0,
      en: `A "regression" is something that worked before and broke.`,
      pt: `"Regression" é algo que funcionava antes e quebrou.`,
    },
    {
      q: `Which sentence is the most natural?`,
      options: [`The bug occurs when the list is empty.`, `The bug is happened when the list is empty.`, `The bug occur when list empty.`],
      answer: 0,
      en: `"Occurs when..." is precise and correct.`,
      pt: `"Occurs when..." é preciso e correto.`,
    },
  ],
  incident: [
    {
      q: `Which update tells people what you are doing right now?`,
      options: [`We've identified the cause and we're rolling out a fix.`, `The incident was a bad one and many people were annoyed by it.`, `Everything is probably fine now, but we have not checked anything.`],
      answer: 0,
      en: `A good update says the impact, what we know and what we are doing.`,
      pt: `Uma boa atualização diz o impacto, o que sabemos e o que estamos fazendo.`,
    },
    {
      q: `Which sentence is correct about how long the system has been down?`,
      options: [`The system has been down since 10:00.`, `The system is being down since 10:00.`, `The system was down since 10:00.`],
      answer: 0,
      en: `With "since", use the present perfect: "has been down".`,
      pt: `Com "since", use o present perfect: "has been down".`,
    },
    {
      q: `Which wording is blameless?`,
      options: [`The deploy script didn't validate the config.`, `Someone was careless when they changed the config.`, `Alex forgot to validate the config before deploying.`],
      answer: 0,
      en: `Blame the process, not the person.`,
      pt: `Culpe o processo, não a pessoa.`,
    },
    {
      q: `How should an update usually end?`,
      options: [`Next update in 30 minutes.`, `We do not know when this will end.`, `Good luck to everyone involved.`],
      answer: 0,
      en: `Always say when the next update comes.`,
      pt: `Sempre diga quando vem a próxima atualização.`,
    },
  ],
  interview: [
    {
      q: `Before you code, you want to check the problem. What do you say?`,
      options: [`Can I ask a couple of clarifying questions first, please?`, `Can I make a couple of clarifying questions first?`, `I can do some clarifying questions first, no?`],
      answer: 0,
      en: `We "ask" a question; we do not "make" one.`,
      pt: `Nós "ask" uma pergunta; não "make".`,
    },
    {
      q: `Which sentence is correct about your job?`,
      options: [`I've worked there since early 2020.`, `I am working there since 2020.`, `I work there since 2020.`],
      answer: 0,
      en: `With "since" use the present perfect: "I've worked".`,
      pt: `Com "since", use o present perfect: "I've worked".`,
    },
    {
      q: `In a STAR answer, which letter is "what changed in the end"?`,
      options: [`Situation`, `Action`, `Result`],
      answer: 2,
      en: `STAR: Situation, Task, Action, Result.`,
      pt: `STAR: Situation, Task, Action, Result.`,
    },
    {
      q: `You are stuck. Which phrase is natural?`,
      options: [`I'm not sure yet. Could I get a hint?`, `I don't know nothing about this problem.`, `Just tell me the answer, I give up.`],
      answer: 0,
      en: `Be honest and ask for a hint politely.`,
      pt: `Seja honesto e peça uma dica com educação.`,
    },
  ],
  'async-writing': [
    {
      q: `Which message puts the point first?`,
      options: [`Could you review PR #482 by Thursday? It unblocks the release.`, `Hi! So, yesterday we had a meeting and then I kept thinking about the release and PR #482...`, `PR #482. Release.`],
      answer: 0,
      en: `Start with what you need, then add the reason.`,
      pt: `Comece com o que você precisa, depois dê o motivo.`,
    },
    {
      q: `Which is a polite follow-up?`,
      options: [`Just a quick reminder about the access request.`, `Answer me right now, I have been waiting too long.`, `Why did you ignore my request for access?`],
      answer: 0,
      en: `"Just a quick reminder" is polite and normal.`,
      pt: `"Just a quick reminder" é educado e normal.`,
    },
    {
      q: `Which sentence is correct about asking for feedback?`,
      options: [`I need some feedback on the draft, please.`, `I need a feedback on the draft.`, `I need some feedbacks on the draft.`],
      answer: 0,
      en: `"Feedback" is uncountable: no "a" and no plural.`,
      pt: `"Feedback" é incontável: sem "a" e sem plural.`,
    },
    {
      q: `Which is the softest way to ask for a new deadline?`,
      options: [`I'd like to move the deadline.`, `I want to move the deadline.`, `Move the deadline, please.`],
      answer: 0,
      en: `"I'd like to" is softer than "I want to".`,
      pt: `"I'd like to" é mais suave que "I want to".`,
    },
  ],
  meetings: [
    {
      q: `You want to add something to the discussion. What do you say?`,
      options: [`Can I add something?`, `Can I to add something?`, `I will add you something.`],
      answer: 0,
      en: `"Can I add something?" is the natural way to join in.`,
      pt: `"Can I add something?" é o jeito natural de entrar na conversa.`,
    },
    {
      q: `Which sentence is correct about discussing a plan?`,
      options: [`We discussed the plan.`, `We discussed about the plan.`, `We discussed of the plan.`],
      answer: 0,
      en: `"Discuss" does not need "about".`,
      pt: `"Discuss" não precisa de "about".`,
    },
    {
      q: `You want to leave a topic for later. What can you say?`,
      options: [`Let's park that for now.`, `Let's park that to now.`, `Let's leave that in the parking.`],
      answer: 0,
      en: `"Park" something means leave it for later.`,
      pt: `"Park" algo significa deixar para depois.`,
    },
    {
      q: `Which sentence is correct about agreeing with someone?`,
      options: [`I agree with you.`, `I am agree with you.`, `I agree you.`],
      answer: 0,
      en: `"Agree" is a verb: "I agree", not "I am agree".`,
      pt: `"Agree" é um verbo: "I agree", não "I am agree".`,
    },
  ],
  'false-friends': [
    {
      q: `"We ___ use Postgres." (the Portuguese is "atualmente")`,
      options: [`currently`, `actually`, `eventually`],
      answer: 0,
      en: `"Actually" means "na verdade". For "atualmente", use "currently".`,
      pt: `"Actually" significa "na verdade". Para "atualmente", use "currently".`,
    },
    {
      q: `What does "pretend" mean?`,
      options: [`fingir`, `pretender`, `prender`],
      answer: 0,
      en: `"Pretend" means to act as if something were true. For "pretender", use "intend to".`,
      pt: `"Pretend" é fingir. Para "pretender", use "intend to".`,
    },
    {
      q: `Which sentence is correct about software?`,
      options: [`The software is completely up to date.`, `The softwares are up to date.`, `The softwares is up to date.`],
      answer: 0,
      en: `"Software" is uncountable: no plural.`,
      pt: `"Software" é incontável: não tem plural.`,
    },
    {
      q: `Choose the preposition: "This depends ___ the data volume."`,
      options: [`on`, `of`, `from`],
      answer: 0,
      en: `The verb is "depend on".`,
      pt: `O verbo é "depend on".`,
    },
  ],
  'trade-offs': [
    {
      q: `Which sentence explains a trade-off?`,
      options: [`The main trade-off is simplicity versus flexibility.`, `The main trade is simple against flexible things.`, `The trade-off is simply a thing we both like.`],
      answer: 0,
      en: `A trade-off is what you gain and what you give up.`,
      pt: `Um trade-off é o que você ganha e o que você abre mão.`,
    },
    {
      q: `You are guessing a duration. Which is better?`,
      options: [`It should take about three days.`, `It will take exactly three days, I promise.`, `It takes three days maybe.`],
      answer: 0,
      en: `For an estimate, "should" and "about" show it is not a promise.`,
      pt: `Em uma estimativa, "should" e "about" mostram que não é promessa.`,
    },
    {
      q: `Which sentence is correct about speed?`,
      options: [`This option is faster.`, `This option is more faster.`, `This option is most fast.`],
      answer: 0,
      en: `Short adjectives take "-er": faster, simpler. Do not add "more".`,
      pt: `Adjetivos curtos usam "-er": faster, simpler. Não acrescente "more".`,
    },
    {
      q: `Which one means "we are late"?`,
      options: [`We're a bit behind schedule on this.`, `We're right on track today.`, `We're well ahead of schedule.`],
      answer: 0,
      en: `"Behind schedule" means late. "On track" means fine.`,
      pt: `"Behind schedule" é atrasado. "On track" é no prazo.`,
    },
  ],
}
