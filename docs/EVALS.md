# Avaliacoes (evals)

O que o app promete sobre como a pessoa aprende (revisao espacada, dificuldade que se ajusta, pratica variada, busca nos guias) e medido aqui, com estudos publicados como referencia. Rode tudo com `npm run evals` (a tabela mais abaixo e regenerada; o texto fora dela e escrito a mao).

## Como funciona

- **Aprendizes simulados.** Nao ha usuarios reais nesta etapa. Cada avaliacao usa aprendizes artificiais com memoria que **nao e a do agendador** (outras curvas de esquecimento, outros ritmos), para o teste nao ser circular. Os modelos dos simuladores foram validados primeiro contra criterios que nao dependem do app (E00); so depois entraram nas demais.
- **Criterio antes do numero.** Cada avaliacao diz, antes de rodar, qual estudo apoia a ideia, o que ele afirma, como medimos aqui e o que conta como aprovado. Os limiares nunca foram afrouxados para passar.
- **Reprovar e um achado.** Quando uma avaliacao reprova, ou se corrige o codigo (se a literatura apoia), ou o limite fica registrado como lacuna conhecida, com a explicacao. A suite so quebra com reprovacao sem explicacao.
- **O que mudou por causa das avaliacoes:** a dificuldade passou a subir so depois de 4 acertos seguidos e a cair com 1 erro (E04 achou acerto de 62-79%, fora da faixa-alvo); a busca passou a exigir cobertura minima dos termos da pergunta (E09 achou guias sem relacao devolvidos como fonte); o banco de perguntas teve as opcoes reescritas para a certa nao ser a mais longa (E10).
- **Conjunto reservado.** O corte da busca foi escolhido num conjunto de perguntas e confirmado em outro, escrito depois (E09h).

## Limites gerais (leia antes de citar)

- Simulacao nao e ensaio com pessoas. Ela mostra se o mecanismo se comporta como a literatura descreve, nao que o app ensina melhor que outro. Esse teste so se faz com usuarios reais e um grupo de comparacao.
- Os estudos sao de laboratorio e de sala de aula, em geral com outro material (listas de palavras, textos) e outras populacoes.
- Conjuntos pequenos (40 a 62 perguntas de busca, 40 itens de quiz) dao margens de erro grandes.

## Busca com embeddings reais (E09b)

Precisa de uma chave de API e envia os trechos dos guias ao provedor, por isso so roda se voce pedir:

```
EVAL_EMBED_KEY=sua-chave npm run evals
```

Opcionais: `EVAL_EMBED_PROVIDER` (padrao `openai`) e `EVAL_EMBED_MODEL`. Sem a chave, a avaliacao aparece como pulada. A chave so vive no processo e nao e gravada.

## Resultados

<!-- evals:start -->
Gerado por `npm run evals` em 2026-12-12: 18 avaliacoes, 13 passaram, 4 lacunas conhecidas, 1 puladas, 0 reprovadas.

| Id | Avaliacao | Area | Resultado |
|---|---|---|---|
| E00 | Os aprendizes simulados sao plausiveis (antes de usa-los para avaliar o agendador) | memoria | passou |
| E01 | Revisoes espacadas lembram mais que revisoes amontoadas, com o mesmo numero de revisoes | memoria | passou |
| E01b | O espacamento do app tambem supera uma agenda simples de uma revisao por dia | memoria | lacuna conhecida |
| E02 | Agendamento adaptativo vs Leitner vs revisar todo dia, em aprendizes que o agendador nunca viu | memoria | lacuna conhecida |
| E03 | A revisao chega quando lembrar ainda exige esforco (nem facil demais, nem tarde demais) | memoria | passou |
| E04 | O controle de dificuldade mantem o acerto perto de 85% | dificuldade | passou |
| E05 | O plano do dia mistura os tipos de pratica em vez de agrupa-los | pratica | passou |
| E06 | Toda licao e feita de recuperacao ativa, com retorno apos cada item | conteudo | passou |
| E07 | A certeza declarada protege contra chutes sortudos e marca erros confiantes | pratica | lacuna conhecida |
| E08 | A mistura de formatos converge para o que funciona para a pessoa, acompanha mudancas e nao se prende | adaptacao | passou |
| E09 | A busca lexical acha o guia certo e sabe quando nao ha resposta | busca | passou |
| E09b | Busca por significado (embeddings reais) vs somente lexical: ganho nas parafrases sem perder nas outras | busca | pulada |
| E09h | O corte de cobertura da busca se mantem em perguntas novas (conjunto reservado) | busca | passou |
| E10 | As perguntas do banco seguem boas praticas de escrita de itens de multipla escolha | conteudo | passou |
| E11 | O nome de um assunto leva a licao ao guia certo | busca | passou |
| E13 | O agendador respeita suas regras em milhares de sequencias aleatorias de revisoes | robustez | passou |
| E14 | Escolher o que praticar pelo planejador rende mais que escolher ao acaso ou so o que venceu | pratica | lacuna conhecida |
| E14b | O planejador protege os assuntos que sao dificeis para a pessoa | pratica | passou |

### E00. Os aprendizes simulados sao plausiveis (antes de usa-los para avaliar o agendador)

**Resultado: passou**

**Estudos:**
- Ebbinghaus (1885). Uber das Gedachtnis. Duncker & Humblot (curva do esquecimento).
- Pavlik & Anderson (2005). Cognitive Science, 29, 559-586. <https://api.crossref.org/works/10.1207%2FS15516709COG0000_14>

**O que se espera:** Um simulador so serve para avaliar um agendador se (1) quem estuda com disciplina aprende, e (2) quem para de revisar esquece.

**Como medimos:** Para cada familia: 300 aprendizes. (1) Revisao todo dia por 90 dias: chance media de lembrar. (2) Um unico estudo e nenhuma revisao: chance de lembrar apos 7 e apos 30 dias. Criterios independentes do agendador do app.

**Criterio de aprovacao (fixado antes):** Em todas as familias: revisar todo dia >= 0,90; apos 7 dias entre 0,10 e 0,80; apos 30 dias entre 0,02 e 0,50.

**Medidas:**
- exp-spacing: todo dia (90d): 0.998
- exp-spacing: sem revisar, 7d: 0.646
- exp-spacing: sem revisar, 30d: 0.18
- two-process: todo dia (90d): 0.905
- two-process: sem revisar, 7d: 0.264
- two-process: sem revisar, 30d: 0.052
- act-r: todo dia (90d): 0.999
- act-r: sem revisar, 7d: 0.338
- act-r: sem revisar, 30d: 0.077
- mixed: todo dia (90d): 0.977
- mixed: sem revisar, 7d: 0.414
- mixed: sem revisar, 30d: 0.104

**O que nao prova:** Plausibilidade qualitativa, nao ajuste a dados. Os criterios foram escritos antes de mexer nos parametros; so as familias que reprovaram neles foram ajustadas (two-process e act-r), e nenhum parametro foi escolhido olhando o desempenho do app.

### E01. Revisoes espacadas lembram mais que revisoes amontoadas, com o mesmo numero de revisoes

**Resultado: passou**

**Estudos:**
- Cepeda, Pashler, Vul, Wixted & Rohrer (2006). Distributed practice in verbal recall tasks: A review and quantitative synthesis. Psychological Bulletin, 132(3), 354-380. <https://pubmed.ncbi.nlm.nih.gov/16719566/>
- Pavlik & Anderson (2005). Practice and forgetting effects on vocabulary memory: An activation-based model of the spacing effect. Cognitive Science, 29, 559-586. <https://api.crossref.org/works/10.1207%2FS15516709COG0000_14>

**O que se espera:** Com o mesmo esforco de estudo, distribuir as revisoes no tempo produz mais lembranca a longo prazo do que concentra-las (efeito de espacamento).

**Como medimos:** 4 familias de aprendizes simulados (nenhuma usa o modelo do agendador), 60 assuntos por familia, 8 sementes. Orcamento fixo de 6 revisoes por assunto: (a) todas no mesmo dia, (b) uma por dia em 6 dias, (c) as datas escolhidas pelo agendador do app. Mede a chance de lembrar no dia 90.

**Criterio de aprovacao (fixado antes):** Em TODAS as familias: app >= amontoado + 0,10 no dia 90.

**Medidas:**
- exp-spacing: amontoado 0.418 | diario 0.469 | app 0.647 (6a revisao no dia 49)
- two-process: amontoado 0.159 | diario 0.269 | app 0.28 (6a revisao no dia 21)
- act-r: amontoado 0.023 | diario 0.068 | app 0.446 (6a revisao no dia 44)
- mixed: amontoado 0.201 | diario 0.267 | app 0.445 (6a revisao no dia 37)

**O que nao prova:** Mede o agendador contra modelos de memoria, nao contra pessoas. O espacamento e um efeito robusto na literatura, mas a forma exata da curva varia entre pessoas e materiais.

### E01b. O espacamento do app tambem supera uma agenda simples de uma revisao por dia

**Resultado: lacuna conhecida**

**Estudos:**
- Cepeda, Pashler, Vul, Wixted & Rohrer (2006). Distributed practice in verbal recall tasks: A review and quantitative synthesis. Psychological Bulletin, 132(3), 354-380. <https://pubmed.ncbi.nlm.nih.gov/16719566/>
- Pavlik & Anderson (2005). Practice and forgetting effects on vocabulary memory: An activation-based model of the spacing effect. Cognitive Science, 29, 559-586. <https://api.crossref.org/works/10.1207%2FS15516709COG0000_14>

**O que se espera:** Alem de superar o amontoado, escolher as datas (em vez de revisar em dias seguidos) deve render lembranca maior no longo prazo.

**Como medimos:** 4 familias de aprendizes simulados (nenhuma usa o modelo do agendador), 60 assuntos por familia, 8 sementes. Orcamento fixo de 6 revisoes por assunto: (a) todas no mesmo dia, (b) uma por dia em 6 dias, (c) as datas escolhidas pelo agendador do app. Mede a chance de lembrar no dia 90. Compara o app com a agenda "uma por dia".

**Criterio de aprovacao (fixado antes):** Em TODAS as familias: app >= diario + 0,05 no dia 90. (Limiar fixado antes de ver o resultado.)

**Medidas:**
- exp-spacing: amontoado 0.418 | diario 0.469 | app 0.647 (6a revisao no dia 49)
- two-process: amontoado 0.159 | diario 0.269 | app 0.28 (6a revisao no dia 21)
- act-r: amontoado 0.023 | diario 0.068 | app 0.446 (6a revisao no dia 44)
- mixed: amontoado 0.201 | diario 0.267 | app 0.445 (6a revisao no dia 37)

**Lacuna conhecida:** Na familia two-process o app fica a frente do diario por uma margem pequena (cerca de 1 ponto), abaixo dos 5 do criterio. Em nenhuma familia o app fica atras do diario; so a margem e menor que a esperada onde a memoria consolida depressa com revisoes em dias seguidos.

**O que nao prova:** Com so 6 revisoes a diferenca entre espacar e revisar em dias seguidos e pequena em memorias que consolidam rapido; o criterio de 0,05 e uma expectativa nossa, nao um numero da literatura.

### E02. Agendamento adaptativo vs Leitner vs revisar todo dia, em aprendizes que o agendador nunca viu

**Resultado: lacuna conhecida**

**Estudos:**
- Settles & Meeder (2016). A trainable spaced repetition model for language learning. ACL 2016, 1848-1858. <https://aclanthology.org/P16-1174/>
- Cepeda, Pashler, Vul, Wixted & Rohrer (2006). Distributed practice in verbal recall tasks: A review and quantitative synthesis. Psychological Bulletin, 132(3), 354-380. <https://pubmed.ncbi.nlm.nih.gov/16719566/>
- Pavlik & Anderson (2005). Practice and forgetting effects on vocabulary memory: An activation-based model of the spacing effect. Cognitive Science, 29, 559-586. <https://api.crossref.org/works/10.1207%2FS15516709COG0000_14>

**O que se espera:** Um agendador que se adapta ao desempenho deve lembrar tanto quanto uma escada fixa (Leitner) com esforco parecido ou menor; revisar tudo todo dia e o teto de memoria e o piso de eficiencia.

**Como medimos:** 180 dias, 24 assuntos, 8 sementes, nas 4 familias de aprendizes. Compara o app, o Leitner e "todo dia". Mede a chance media de lembrar no comeco de cada dia e o numero de revisoes por assunto.

**Criterio de aprovacao (fixado antes):** Em TODAS as familias: lembranca media do app >= Leitner - 0,03 com no maximo 1,15x as revisoes do Leitner; e o app usa pelo menos 4x menos revisoes que "todo dia".

**Medidas:**
- exp-spacing: app (lembranca | revisoes): 0.931 | 11
- exp-spacing: Leitner: 0.926 | 10.9
- exp-spacing: todo dia: 0.999 | 179
- two-process: app (lembranca | revisoes): 0.906 | 29.4
- two-process: Leitner: 0.763 | 31.7
- two-process: todo dia: 0.943 | 179
- act-r: app (lembranca | revisoes): 0.858 | 17.3
- act-r: Leitner: 0.839 | 12.6
- act-r: todo dia: 0.999 | 179
- mixed: app (lembranca | revisoes): 0.894 | 21.8
- mixed: Leitner: 0.824 | 21.1
- mixed: todo dia: 0.975 | 179

**Lacuna conhecida:** Na familia act-r (memoria muito persistente) o app lembra um pouco mais que o Leitner, mas gasta bem mais revisoes. A causa e uma escolha de produto: um assunto em dificuldade nunca e espacado (volta todo dia ate melhorar), entao cada falha custa revisoes extras. Nas outras tres familias o app iguala ou supera o Leitner com revisoes parecidas ou menos. Nao foi mudada a politica por causa de uma familia simulada; so um teste com pessoas diz se a troca compensa.

**O que nao prova:** Aprendizes simulados com parametros plausiveis, nao ajustados a dados reais. Um bom resultado aqui e condicao necessaria, nao suficiente.

### E03. A revisao chega quando lembrar ainda exige esforco (nem facil demais, nem tarde demais)

**Resultado: passou**

**Estudos:**
- Bjork & Bjork (2011). Making things hard on yourself, but in a good way: Creating desirable difficulties to enhance learning. In Psychology and the Real World (pp. 56-64). Worth Publishers.
- Cepeda et al. (2006), op. cit. <https://pubmed.ncbi.nlm.nih.gov/16719566/>

**O que se espera:** Revisar quando a recuperacao ainda e possivel mas custa algum esforco rende mais que revisar logo depois de aprender (facil demais) ou depois de esquecer (impossivel).

**Como medimos:** Mesmas simulacoes da E02. Mede a chance media de lembrar NO MOMENTO de cada revisao feita pelo app.

**Criterio de aprovacao (fixado antes):** Em todas as familias, a chance media de lembrar no momento da revisao fica entre 0,75 e 0,95.

**Medidas:**
- exp-spacing: 0.923
- two-process: 0.784
- act-r: 0.912
- mixed: 0.856

**O que nao prova:** A faixa 0,75-0,95 e uma leitura de "dificuldade desejavel" e do alvo de ~85% de acerto, nao um numero medido em pessoas. O agendador do app mira 96-98% de retencao desejada (ver srs.ts), ajustado em um unico tipo de aprendiz simulado.

### E04. O controle de dificuldade mantem o acerto perto de 85%

**Resultado: passou**

**Estudos:**
- Wilson, Shenhav, Straccia & Cohen (2019). The Eighty Five Percent Rule for optimal learning. Nature Communications, 10, 4646. <https://pmc.ncbi.nlm.nih.gov/articles/PMC6831579>
- Bjork & Bjork (2011). Making things hard on yourself, but in a good way: Creating desirable difficulties to enhance learning.

**O que se espera:** A aprendizagem e mais rapida quando a tarefa tem dificuldade em que o aprendiz acerta cerca de 85% das vezes (erra ~15%), nem facil demais nem dificil demais.

**Como medimos:** Aprendizes de 4 habilidades diferentes (theta = 0, 1, 2, 3 em logit) praticam 300 vezes; a chance de acerto e sigmoide(theta - dificuldade), com a dificuldade 1 a 5 do app. Compara o controle do app (nextDifficulty) com nivel fixo 3, nivel fixo 2 (o inicial) e nivel sorteado. Mede o acerto medio nos ultimos 200 lances, 8 sementes.

**Criterio de aprovacao (fixado antes):** Desvio medio do controle em relacao a 0,85 <= 0,08 e menor que o de CADA uma das tres alternativas.

**Medidas:**
- desvio medio de 0,85: controle: 0.022
- desvio medio de 0,85: nivel 3: 0.15
- desvio medio de 0,85: nivel 2: 0.097
- desvio medio de 0,85: sorteado: 0.154
- acerto do controle, habilidade 0: 0.803
- acerto do controle, habilidade 1: 0.834
- acerto do controle, habilidade 2: 0.841
- acerto do controle, habilidade 3: 0.863

**O que nao prova:** Wilson et al. demonstram a regra em tarefas simples de classificacao binaria com ruido gaussiano e avisam que estende-la a aprendizagem escolar e especulativo. Aqui so se mostra que o controle do app mira esse alvo; nao que 85% seja o ideal para aprender ingles.

### E05. O plano do dia mistura os tipos de pratica em vez de agrupa-los

**Resultado: passou**

**Estudos:**
- Rohrer & Taylor (2007). The shuffling of mathematics problems improves learning. Instructional Science, 35, 481-498. <https://doi.org/10.1007/S11251-007-9015-8>
- Kornell & Bjork (2008). Learning concepts and categories: Is spacing the "enemy of induction"? Psychological Science, 19(6), 585-592. <https://pubmed.ncbi.nlm.nih.gov/18578849/>

**O que se espera:** Misturar tipos de problema na pratica (intercalar) rende mais, em teste tardio, do que agrupar por tipo (bloquear), embora quem estuda ache o contrario.

**Como medimos:** 2000 dias de plano sorteados: 12 assuntos de habilidades variadas (7 habilidades), 6 escolhidos por pickTargets. Mede a fracao de vizinhos do plano com a MESMA habilidade e compara com uma ordem embaralhada ao acaso e com uma ordem agrupada por habilidade.

**Criterio de aprovacao (fixado antes):** Fracao de vizinhos de mesma habilidade do planejador <= a do embaralhamento ao acaso + 0,03, e <= metade da do agrupado por habilidade.

**Medidas:**
- vizinhos de mesma habilidade: plano: 0.139
- embaralhado ao acaso: 0.141
- agrupado por habilidade: 0.35

**O que nao prova:** O benefício da intercalacao foi medido em tarefas de categorizacao e matematica; ajuda menos quando os itens tem pouco em comum ou o aprendiz e iniciante. Aqui medimos so se o plano mistura, nao se isso melhora a aprendizagem de ingles.

### E06. Toda licao e feita de recuperacao ativa, com retorno apos cada item

**Resultado: passou**

**Estudos:**
- Roediger & Karpicke (2006). Test-enhanced learning: Taking memory tests improves long-term retention. Psychological Science, 17(3), 249-255. <https://pubmed.ncbi.nlm.nih.gov/16507066/>
- Karpicke & Roediger (2008). The critical importance of retrieval for learning. Science, 319, 966-968. <https://doi.org/10.1126/science.1152408>

**O que se espera:** Ser testado (recuperar da memoria) rende mais retencao tardia do que reestudar o mesmo material; a recuperacao e o que consolida.

**Como medimos:** Monta TODAS as combinacoes de habilidade (7) x camada de pratica (3) x dificuldade (1 a 5) x aparelho com/sem voz x com/sem reconhecimento de fala x idioma da explicacao (pt, en) = 840 licoes. Confere que cada passo e um exercicio de recuperacao (quiz, ditado ou pronuncia, nunca leitura passiva), que a licao tem pelo menos 4 itens e que toda pergunta traz explicacao para mostrar DEPOIS de responder.

**Criterio de aprovacao (fixado antes):** 100% das licoes: so passos de recuperacao, nenhum passo vazio, >= 4 itens, toda pergunta com explicacao.

**Medidas:**
- licoes montadas: 840
- licoes com problema: 0

**O que nao prova:** Verifica a estrutura das licoes, nao a qualidade pedagogica de cada item. O efeito do teste foi medido com material verbal e intervalos de dias a semanas; aqui nao ha reestudo para comparar.

### E07. A certeza declarada protege contra chutes sortudos e marca erros confiantes

**Resultado: lacuna conhecida**

**Estudos:**
- Butterfield & Metcalfe (2001). Errors committed with high confidence are hypercorrected. Journal of Experimental Psychology: Learning, Memory, and Cognition, 27(6), 1491-1494. <https://doi.org/10.1037//0278-7393.27.6.1491>

**O que se espera:** Erros cometidos com muita certeza sao corrigidos com mais facilidade quando recebem feedback (hipercorrecao), o que mostra que a certeza e um sinal util sobre o que a pessoa realmente sabe; um acerto dito "chute" e fragil.

**Como medimos:** (1) Propriedades: em 400 revisoes sorteadas, um erro confiante e sempre uma falha (volta no mesmo dia) mesmo com nota parcial, e um acerto fragil nunca dura mais que o mesmo acerto sem a marca. (2) Simulacao: aprendizes mixed que acertam 1/3 das vezes chutando (prova de multipla escolha de 3 opcoes), 24 assuntos, 180 dias, 8 sementes, declarando certeza de forma coerente com o que sabem. Compara o app usando a certeza com o app ignorando-a.

**Criterio de aprovacao (fixado antes):** (1) 100% dos casos obedecem as duas propriedades e o acerto fragil encurta o intervalo em pelo menos 30% dos casos. (2) Com a certeza: lembranca >= sem a certeza - 0,005 e revisoes <= 1,15x; e ganho em pelo menos um dos dois (lembranca +0,01 ou 5% menos revisoes).

**Medidas:**
- erro confiante vira falha: 400/400
- acerto fragil nunca dura mais: 400/400
- acerto fragil encurta o intervalo: 1
- com certeza (lembranca | revisoes | falhas): 0.865 | 19.2 | 4.2
- sem certeza (lembranca | revisoes | falhas): 0.865 | 19 | 3.8

**Lacuna conhecida:** As propriedades (1) valem em 100% dos casos; o que nao aparece e o ganho de agendamento (2): com a certeza o app lembra igual e faz um pouco mais de revisoes. Uma explicacao plausivel e que a calibracao ao aprendiz ja absorve boa parte do efeito dos chutes. O valor que o estudo sugere (apontar ideias erradas que a pessoa tem como certas) nao e medido por metricas de agendamento: ele aparece como "Misconception" nas dificuldades do assunto e na fala da professora. Fica registrado que, no modelo simulado, a certeza nao melhora o intervalo.

**O que nao prova:** A hipercorrecao e um efeito sobre a correcao de erros apos feedback; o app a usa como sinal de que a ideia errada esta instalada, o que e uma extrapolacao. O modelo de como a pessoa declara certeza e uma suposicao nossa (quem sabe tende a dizer certeza).

### E08. A mistura de formatos converge para o que funciona para a pessoa, acompanha mudancas e nao se prende

**Resultado: passou**

**Estudos:**
- Thompson (1933). On the likelihood that one unknown probability exceeds another in view of the evidence of two samples. Biometrika, 25, 285-294.
- Chapelle & Li (2011). An empirical evaluation of Thompson sampling. NIPS 2011. <https://papers.nips.cc/paper/2011/hash/e53a0a2978c28872a4505bdb51db06dc-Abstract.html>
- Pashler, McDaniel, Rohrer & Bjork (2008). Learning styles: Concepts and evidence. Psychological Science in the Public Interest, 9(3), 105-119. <https://pubmed.ncbi.nlm.nih.gov/26162104/>

**O que se espera:** A amostragem de Thompson equilibra explorar e aproveitar: converge para a melhor opcao sem abandonar as outras cedo demais. ATENCAO: Pashler et al. mostram que nao ha evidencia de que ajustar o ensino a "estilos de aprendizagem" melhore a aprendizagem. Esta adaptacao nao pergunta o estilo da pessoa: mede o que seguiu uma lembranca bem-sucedida DELA e so muda a mistura dos formatos, e a eficacia disso em pessoas reais nao esta demonstrada.

**Como medimos:** Pipeline real (formatStats com ponderacao por idade, chooseFormat, minimo de 8 amostras), 8 sementes. Cenarios: A) ditado 0,85 x pronuncia 0,55 (300 lances); B) o inverso; C) iguais, 0,70 (400 lances); D) muda de A para B no lance 180 (360 lances). Mede a fracao do melhor formato nos ultimos 40% e o arrependimento acumulado contra um sorteio igual.

**Criterio de aprovacao (fixado antes):** A e B: melhor formato em >= 80% dos ultimos 40% e arrependimento <= 60% do sorteio. C: nenhum formato abaixo de 15% nem acima de 85%. D: o novo melhor formato em >= 55% dos ultimos 60 lances.

**Medidas:**
- A: ditado melhor, fracao do ditado no fim | arrependimento vs sorteio: 0.932 | 0.157
- B: pronuncia melhor, fracao da pronuncia no fim | arrependimento vs sorteio: 0.954 | 0.14
- C: iguais, fracao do ditado no fim: 0.641
- D: mudou no lance 180, fracao do novo melhor nos ultimos 60: 0.913

**O que nao prova:** So mostra que o algoritmo faz o que se propoe sobre um aprendiz sintetico. NAO mostra que a mistura adaptativa melhora a aprendizagem de pessoas: isso exige um teste controlado. O app mostra os numeros em Progresso para a pessoa poder discordar.

### E09. A busca lexical acha o guia certo e sabe quando nao ha resposta

**Resultado: passou**

**Estudos:**
- Robertson & Zaragoza (2009). The probabilistic relevance framework: BM25 and beyond. Foundations and Trends in Information Retrieval, 3(4), 333-389.
- Thakur, Reimers, Rucklé, Srivastava & Gurevych (2021). BEIR: A heterogeneous benchmark for zero-shot evaluation of information retrieval models. NeurIPS 2021 Datasets and Benchmarks. <https://arxiv.org/abs/2104.08663>

**O que se espera:** BM25 e uma base forte para recuperacao de texto (Thakur et al. 2021) e e a base da busca do app; como todo metodo lexical, perde quando a pergunta nao repete as palavras do texto.

**Como medimos:** 40 perguntas rotuladas (src: evals/data/retrieval.ts) sobre os 10 guias, em 4 categorias: termo exato (10), estilo de consulta de um modelo (12), parafrase sem palavras em comum (10) e fora do dominio (8). Mede recall@1, recall@3 e MRR do guia certo (a nota pode ter varios guias aceitaveis) e, nas de fora do dominio, a fracao sem nenhum resultado.

**Criterio de aprovacao (fixado antes):** exata: recall@3 >= 0,90; estilo-modelo: recall@3 >= 0,80; parafrase: recall@3 >= 0,50; fora: sem resultado em >= 75%.

**Medidas:**
- exata: recall@1 1 | recall@3 1 | MRR 1 | sem resultado 0 (n=10)
- estilo-modelo: recall@1 1 | recall@3 1 | MRR 1 | sem resultado 0 (n=12)
- parafrase: recall@1 0.6 | recall@3 0.6 | MRR 0.6 | sem resultado 0.1 (n=10)
- fora: recall@1 0 | recall@3 0 | MRR 0 | sem resultado 1 (n=8)

**O que nao prova:** Os guias sao poucos (10), entao recall@3 e facil; com centenas de notas a tarefa fica mais dificil. As perguntas foram escritas por quem conhece os guias, o que favorece. Os limiares foram fixados antes de rodar. Processo: a primeira rodada reprovou so em fora do dominio (63% sem resultado: um unico termo fraco em comum devolvia um guia sem relacao). A correcao foi exigir cobertura minima dos termos da pergunta (bm25.ts, MIN_COVERAGE), sem mexer nos limiares. O corte e uma troca: com 0,40 a parafrase caiu de 0,80 para 0,50; escolheu-se 0,30 por varredura neste conjunto (parafrase 0,80 -> 0,60; fora do dominio 0,63 -> 1,00) e a E09h confirma em perguntas escritas depois. Custo: uma pergunta do teste unitario antigo (blockers no daily meeting) perdeu o guia de stand-up, porque so uma das quatro palavras casa.

### E09b. Busca por significado (embeddings reais) vs somente lexical: ganho nas parafrases sem perder nas outras

**Resultado: pulada**

**Estudos:**
- Cormack, Clarke & Buttcher (2009). Reciprocal rank fusion outperforms Condorcet and individual rank learning methods. SIGIR 2009, 758-759. <https://www.doi.org/10.1145/1571941.1572114>
- Thakur et al. (2021). BEIR: A heterogeneous benchmark for zero-shot evaluation of information retrieval models. NeurIPS 2021. <https://arxiv.org/abs/2104.08663>

**O que se espera:** Juntar a lista lexical com a de vetores por fusao de posicoes (RRF) costuma superar cada uma sozinha; BEIR mostra que BM25 e uma base forte e que modelos densos nem sempre a superam fora do seu dominio.

**Como medimos:** As mesmas 62 perguntas rotuladas (QUERIES + HELDOUT) com a busca lexical e com a busca hibrida (embeddings do provedor escolhido, RRF). Compara recall@3 por categoria e a fracao sem resultado fora do dominio.

**Criterio de aprovacao (fixado antes):** Hibrida >= lexical em recall@3 em CADA categoria (exata, estilo-modelo, parafrase); ganho de pelo menos 0,10 em parafrase; fora do dominio sem resultado em >= 75%.

**Por que foi pulada:** precisa de uma chave de API: rode com EVAL_EMBED_KEY=... npm run evals (veja docs/EVALS.md)

**O que nao prova:** Depende do modelo de embeddings e de uma chave: o resultado vale para aquele modelo, em 10 guias e 62 perguntas. O limite MIN_SIM (0,28) foi pensado para modelos da OpenAI; outros podem precisar de outro valor.

### E09h. O corte de cobertura da busca se mantem em perguntas novas (conjunto reservado)

**Resultado: passou**

**Estudos:**
- Robertson & Zaragoza (2009). The probabilistic relevance framework: BM25 and beyond. Foundations and Trends in Information Retrieval, 3(4), 333-389.
- Thakur, Reimers, Rucklé, Srivastava & Gurevych (2021). BEIR: A heterogeneous benchmark for zero-shot evaluation of information retrieval models. NeurIPS 2021 Datasets and Benchmarks. <https://arxiv.org/abs/2104.08663>

**O que se espera:** Um limiar escolhido num conjunto de perguntas precisa valer em perguntas que nao foram usadas para escolhe-lo; senao e sobreajuste ao conjunto de avaliacao.

**Como medimos:** 22 perguntas escritas depois do primeiro corte, nunca usadas para escolher MIN_COVERAGE: 10 parafrases, 4 de estilo de modelo e 8 fora do dominio, inclusive 2 que repetem palavras dos guias (library, async). Mesmos criterios da E09.

**Criterio de aprovacao (fixado antes):** estilo-modelo: recall@3 >= 0,80; parafrase: recall@3 >= 0,50; fora: sem resultado em >= 75%.

**Medidas:**
- estilo-modelo: recall@3 1 | MRR 1 | sem resultado 0 (n=4)
- parafrase: recall@3 0.5 | MRR 0.45 | sem resultado 0.4 (n=10)
- fora: recall@3 0 | MRR 0 | sem resultado 1 (n=8)

**O que nao prova:** Conjunto pequeno (a margem de erro com 8 a 10 perguntas por categoria e grande) e escrito pelas mesmas pessoas. Nao ha categoria de termo exato aqui.

### E10. As perguntas do banco seguem boas praticas de escrita de itens de multipla escolha

**Resultado: passou**

**Estudos:**
- Haladyna, Downing & Rodriguez (2002). A review of multiple-choice item-writing guidelines for classroom assessment. Applied Measurement in Education, 15(3), 309-333. <https://doi.org/10.1207/s15324818ame1503_5>

**O que se espera:** Itens bem escritos nao entregam a resposta por pistas de forma: a opcao certa nao deve ser sistematicamente a mais longa (nem a mais curta), nao se usa "todas/nenhuma das anteriores", e o enunciado e uma pergunta ou frase completa.

**Como medimos:** Analise estatica das perguntas do banco (src/knowledge/quizbank.ts): (a) fracao de itens em que a opcao certa e a mais longa; (b) razao media entre o tamanho da certa e o das erradas; (c) uso de "todas/nenhuma das anteriores"; (d) enunciado e uma pergunta (termina em "?") ou tem lacuna ("___").

**Criterio de aprovacao (fixado antes):** (a) entre 0,20 e 0,45 (o acaso e ~0,33; bilateral: a mais longa nao pode ser sempre a certa, nem sempre a errada); (b) entre 0,80 e 1,25; (c) nenhum; (d) 100%. Nota de processo: o criterio comecou so com o limite superior (<= 0,45); ele pegou o defeito (certa 34% mais longa), a correcao exagerou (certa a mais longa em 10%) e por isso o limite inferior foi acrescentado.

**Medidas:**
- perguntas: 40
- certa e a mais longa: 0.35
- razao certa/erradas: 1.01
- todas/nenhuma das anteriores: 0
- enunciado e pergunta ou lacuna: 1

**O que nao prova:** Mede pistas de forma que se detectam por contagem. Nao mede se os distratores sao plausiveis nem se ha uma unica resposta correta: isso pede revisao humana ou um modelo-juiz.

### E11. O nome de um assunto leva a licao ao guia certo

**Resultado: passou**

**Estudos:**
- Robertson & Zaragoza (2009). The probabilistic relevance framework: BM25 and beyond. Foundations and Trends in Information Retrieval, 3(4), 333-389.
- Thakur, Reimers, Rucklé, Srivastava & Gurevych (2021). BEIR: A heterogeneous benchmark for zero-shot evaluation of information retrieval models. NeurIPS 2021 Datasets and Benchmarks. <https://arxiv.org/abs/2104.08663>

**O que se espera:** Para montar uma licao sem IA, o app transforma o nome do assunto (livre, criado pela tutora ou pela pessoa) em guias; isso so serve se o guia escolhido for o relevante.

**Como medimos:** 24 nomes de assunto realistas, cada um com os guias aceitaveis. Mede se o PRIMEIRO guia devolvido por guidesFor e aceitavel (top-1) e se algum dos 2 usados na licao e (top-2).

**Criterio de aprovacao (fixado antes):** top-2 >= 0,85 e top-1 >= 0,70.

**Medidas:**
- top-1: 0.92
- top-2: 1
- erros: nenhum

**O que nao prova:** Nomes escritos por nos para o dominio dos guias. Assuntos fora dele caem nos guias padrao da habilidade (por desenho), o que esta avaliacao nao mede.

### E13. O agendador respeita suas regras em milhares de sequencias aleatorias de revisoes

**Resultado: passou**

**O que se espera:** O README promete: intervalos limitados a 120 dias, nunca mais de 2,5x o que a pessoa ja provou lembrar, uma falha volta no mesmo dia, o que e dificuldade nunca e espacado, e as primeiras revisoes seguem uma rampa (1, 3, 7 dias). Essas promessas valem para QUALQUER historico, nao so para os caminhos felizes dos testes unitarios.

**Como medimos:** 3000 assuntos, 40 revisoes cada (120 mil revisoes), com intervalos entre revisoes de 0 a 400 dias, notas de 0 a 1 (inclusive extremos), certeza declarada (erro confiante, acerto fragil) e calibracao ligada ou desligada. Depois de CADA revisao confere 10 invariantes.

**Criterio de aprovacao (fixado antes):** Zero violacoes em todos os invariantes.

**Medidas:**
- revisoes verificadas: 120000
- invariantes violados: nenhum

**O que nao prova:** Teste de propriedades por sorteio: encontra violacoes provaveis, nao prova a ausencia de todas. Nao avalia se as regras sao as melhores, so se sao cumpridas.

### E14. Escolher o que praticar pelo planejador rende mais que escolher ao acaso ou so o que venceu

**Resultado: lacuna conhecida**

**Estudos:**
- Settles & Meeder (2016). A trainable spaced repetition model for language learning. ACL 2016. <https://aclanthology.org/P16-1174/>
- Roediger & Karpicke (2006). Test-enhanced learning. Psychological Science, 17(3), 249-255. <https://pubmed.ncbi.nlm.nih.gov/16507066/>

**O que se espera:** Com tempo limitado por dia, priorizar o que esta mais perto de ser esquecido rende mais lembranca do que praticar sem criterio.

**Como medimos:** 40 assuntos, 6 estacoes por dia (nao cabe tudo que vence), 60 dias, 8 sementes, aprendizes da familia mixed. Mesmo agendador em todos; so muda COMO se escolhe as 6 do dia: planejador do app (planDay), ao acaso, o assunto revisado ha mais tempo, e so o vencido mais antigo (SRS classico). Mede a chance media de lembrar entre os dias 20 e 60.

**Criterio de aprovacao (fixado antes):** planejador >= ao acaso + 0,03, e planejador >= so-o-vencido - 0,01 (nao pior que o SRS simples).

**Medidas:**
- planejador: lembranca media | chance no momento da revisao: 0.709 | 0.521
- ao acaso: lembranca media | chance no momento da revisao: 0.721 | 0.702
- o mais antigo: lembranca media | chance no momento da revisao: 0.727 | 0.664
- so o vencido: lembranca media | chance no momento da revisao: 0.734 | 0.542

**Lacuna conhecida:** Troca de desenho, nao erro: o planejador prioriza os assuntos mais fracos (o README diz "weakest first"), e quando ha mais assuntos vencidos do que estacoes no dia isso deixa os fortes vencidos acumularem atraso. Medido, o planejador da a MELHOR lembranca ao terco mais fraco de todas as estrategias (E14b) e paga com menos lembranca nos fortes e na media. Se a media geral for mais importante que proteger o que e dificil, "o vencido mais antigo" e a alternativa; so um teste com pessoas diz qual dos dois vale mais.

**O que nao prova:** Aprendizes simulados com um orcamento fixo por dia. Pessoas escolhem o que estudar, pulam dias e se cansam.

### E14b. O planejador protege os assuntos que sao dificeis para a pessoa

**Resultado: passou**

**Estudos:**
- Karpicke & Roediger (2008). The critical importance of retrieval for learning. Science, 319, 966-968. <https://doi.org/10.1126/science.1152408>
- Bjork & Bjork (2011). Desirable difficulties, op. cit.

**O que se espera:** Quem pratica o que tem mais dificuldade lembra mais desse material do que quem pratica sem esse foco (a intencao declarada do planejador: "mais fracos primeiro").

**Como medimos:** Mesmas simulacoes da E14. Separa os 40 assuntos em tercos pela memoria inicial de cada aprendiz (chance de lembrar apos 7 dias de um unico estudo, que nao depende da estrategia) e mede a lembranca media do terco MAIS FRACO e do MAIS FORTE entre os dias 20 e 60.

**Criterio de aprovacao (fixado antes):** A lembranca do terco mais fraco com o planejador e a maior entre as quatro estrategias.

**Medidas:**
- planejador: terco mais fraco | terco mais forte: 0.603 | 0.808
- ao acaso: terco mais fraco | terco mais forte: 0.552 | 0.867
- o mais antigo: terco mais fraco | terco mais forte: 0.497 | 0.932
- so o vencido: terco mais fraco | terco mais forte: 0.53 | 0.921

**O que nao prova:** Mostra que a prioridade faz o que promete; nao mostra que proteger os fracos e melhor para o objetivo da pessoa. A E14 mostra o custo.

<!-- evals:end -->
