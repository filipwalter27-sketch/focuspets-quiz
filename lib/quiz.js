// Quiz content. Lives on the server only, so players can't peek at the answers.
// `a` = index of the right answer in `o`. Options are shuffled every game, except true/false.

export const SECONDS = 20; // time per question

export const QUESTIONS = [
  { q: 'Every ad has one job. What is it?', o: ['To persuade a target audience', 'To entertain as many people as possible', 'To give neutral information', 'To win design awards'], a: 0,
    why: 'To persuade a target audience to <b>buy, use, support or believe</b> something.' },
  { q: 'What does the AIDA model stand for?', o: ['Audience · Image · Design · Advert', 'Attention · Interest · Desire · Action', 'Attention · Information · Decision · Approval', 'Appeal · Interest · Demand · Action'], a: 1,
    why: 'Grab <b>Attention</b>, create <b>Interest</b>, build <b>Desire</b>, push to <b>Action</b>.' },
  { q: 'Which part of a print ad supports the headline?', o: ['Slogan', 'Body copy', 'Strapline', 'Small print'], a: 2,
    why: 'The <b>strapline</b> supports the headline. The slogan is the short brand phrase.' },
  { q: 'Salience means the thing you notice first in an ad.', o: ['True', 'False'], a: 0, tf: true,
    why: '<b>Salience</b> = what stands out first: size, colour, position.' },
  { q: '“Helps fight stress” and “up to 50% off” are examples of…', o: ['Superlatives', 'Rhetorical questions', 'Imperatives', 'Weasel words'], a: 3,
    why: '<b>Weasel words</b> sound strong but promise very little.' },
  { q: 'A model in an ad looks straight at you. This gaze is called…', o: ['Demand', 'Offer', 'Anchorage', 'Packshot'], a: 0,
    why: 'Eyes on you = <b>demand</b> (it asks for a reaction). Looking away = offer.' },
  { q: 'What does “anchorage” mean?', o: ['The logo sits at the bottom', 'The text fixes how we read the image', 'The slogan is repeated', 'A celebrity sponsors the brand'], a: 1,
    why: '<b>Anchorage</b>: the words pin down which meaning of the picture we take.' },
  { q: 'An ad uses an expert, a celebrity or customer reviews. Which appeal is that?', o: ['Pathos', 'Logos', 'Ethos', 'Salience'], a: 2,
    why: '<b>Ethos</b> = trust. Pathos = emotion, logos = logic.' },
  { q: 'Our FocusPets ad: a cute fox + the word “free”. Which appeals?', o: ['Ethos only', 'Logos + ethos', 'No appeal at all', 'Pathos + logos'], a: 3,
    why: 'The cute fox is <b>pathos</b>, “free” is <b>logos</b>.' },
  { q: 'A good ad tries to speak to everyone at once.', o: ['True', 'False'], a: 1, tf: true,
    why: 'False. A successful ad <b>knows exactly who it’s for</b>.' },
  { q: 'Which of these makes an ad unsuccessful?', o: ['One clear message', 'A clear call to action', 'Cluttered, too much text', 'A memorable slogan'], a: 2,
    why: '“BUY NOW!!! 50 FEATURES!!!” = <b>cluttered, no clear message</b>.' },
  { q: 'Writing up your analysis? Use PEEL. What does it stand for?', o: ['Point · Evidence · Explain · Link', 'Plan · Example · Edit · Layout', 'Purpose · Effect · Emotion · Language', 'Point · Example · Ethos · Logos'], a: 0,
    why: '<b>Point · Evidence · Explain · Link</b>. Never just list techniques.' },
];
