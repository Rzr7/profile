// SelectorCard examples. An asterisk toggles the white emphasis used by
// the game's English localisation. Keep the line breaks from the shop.
export const cards=[
  {name:'Elusive Shield',synergies:['Evasion','Shields'],level:3,stars:5,
    lines:['Every *Evasion* has a *10%*','chance to gain *20* stacks of','*Shields*']},
  {name:'Battle Hardened',synergies:['Stamina'],level:2,stars:5,
    lines:['Grants *160* base Health.']},
  {name:'Refraction',synergies:['Evasion'],level:1,stars:1,
    lines:['Triggers once when *health* is','below *30%*, granting *40%*','*evasion* for *3* seconds,','ignoring max values.']},
  {name:'Noxious Shield',synergies:['Poison','Shields'],level:1,stars:5,
    lines:['Every *Poison* has a *30%*','chance to gain *3* stacks of','*Shields*']},
  {name:'Agile Shackles',synergies:['Evasion'],level:5,stars:5,
    lines:['All damage ignores *25*','*evasion*.']},
  {name:'Rage Resistance',synergies:['Crit'],level:1,stars:5,
    lines:["Reduces the enemy's critical",'chance by *5%*.']},
  {name:'Mystic Surge',synergies:['Arcane'],level:2,stars:3,
    lines:['Restores *30% Mana* after','casting *ability*.']},
  {name:'Fortress Barrier',synergies:['Shields'],level:3,stars:3,
    lines:['Inflicts *400* stacks of *Shields*','before the battle begins.']}
];

export const starX=({stars,level})=>120+31*(level-(stars+1)/2);
