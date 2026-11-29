(() => {
  const $=id=>document.getElementById(id);
  const SAFE_IMAGE=/^\/[A-Za-z0-9_-]+\.(jpg|jpeg|png|webp)$/i;
  let locale=navigator.language?.toLowerCase().startsWith('tr')?'tr':'en', epoch=0, controller;
  const texts={
    en:{
      loading:'Loading showcase…',public:'PUBLIC SHOWCASE',tagline:'A few films. A little of me.',
      selection:'HANDPICKED',heading:'Films I keep close',empty:'No showcase films yet.',
      privacy:'Only this selection is shared. Notes and the rest of this library stay private.',
      invite:'Build your own private film shelf on MyMovieList → myshelf.cloud',
      footer:'A personal movie library. Your own space.',
      missing:'This profile is not available.',missingText:'It may be private, or the link may be incorrect.',
      error:'Could not load this profile.',errorText:'Please check your connection and try again.',
      retry:'Try again',home:'A little of your cinema.',
      homeText:'Open a shared profile link to explore someone’s chosen films.',
      defaultName:'A film lover',films:'films',filmOne:'film',
      counts:['Films','Watched','Favorites','Want to watch'],rating:'Personal rating',
      directorsEyebrow:'AUTEURS',directorsHeading:'Favorite Directors',directorRole:'Director',directorOne:'director',directorMany:'directors',
      actorsEyebrow:'PERFORMERS',actorsHeading:'Favorite Actors',actorRole:'Actor',actorOne:'actor',actorMany:'actors',
      studiosEyebrow:'PRODUCTION HOUSES',studiosHeading:'Top Studios',studioRole:'Studio',studioOne:'studio',studioMany:'studios'
    },
    tr:{
      loading:'Vitrin yükleniyor…',public:'HERKESE AÇIK VİTRİN',tagline:'Birkaç film. Benden bir parça.',
      selection:'ÖZENLE SEÇİLDİ',heading:'Yanımda tuttuğum filmler',empty:'Vitrinde henüz film yok.',
      privacy:'Yalnızca bu seçki paylaşılıyor. Notlar ve kütüphanenin geri kalanı özel.',
      invite:'Kendi özel film rafını MyMovieList ile kur → myshelf.cloud',
      footer:'Kişisel film kütüphanen. Sana ait bir alan.',
      missing:'Bu profil görüntülenemiyor.',missingText:'Profil özel olabilir veya bağlantı yanlış olabilir.',
      error:'Profil yüklenemedi.',errorText:'İnternet bağlantını kontrol edip yeniden dene.',
      retry:'Yeniden dene',home:'Sinemandan bir parça.',
      homeText:'Birinin seçtiği filmleri keşfetmek için paylaşılan profil bağlantısını aç.',
      defaultName:'Bir sinemasever',films:'film',filmOne:'film',
      counts:['Film','İzlenen','Favori','İzlenecek'],rating:'Kişisel puan',
      directorsEyebrow:'YÖNETMENLER',directorsHeading:'Favori Yönetmenler',directorRole:'Yönetmen',directorOne:'yönetmen',directorMany:'yönetmen',
      actorsEyebrow:'OYUNCULAR',actorsHeading:'Favori Oyuncular',actorRole:'Oyuncu',actorOne:'oyuncu',actorMany:'oyuncu',
      studiosEyebrow:'YAPIM STÜDYOLARI',studiosHeading:'Öne Çıkan Stüdyolar',studioRole:'Stüdyo',studioOne:'stüdyo',studioMany:'stüdyo'
    }
  };
  const el=(tag,className,text)=>{const node=document.createElement(tag); if(className)node.className=className; if(text!=null)node.textContent=text; return node;};
  const safeImage=path=>typeof path==='string' && SAFE_IMAGE.test(path)?path:null;
  const monogram=name=>{
    const parts=String(name||'').trim().split(/\s+/).filter(Boolean);
    if(!parts.length)return '◈';
    if(parts.length===1)return [...parts[0]].slice(0,2).join('').toUpperCase();
    return ([...parts[0]][0]+[...parts[parts.length-1]][0]).toUpperCase();
  };
  const countLabel=(n,one,many)=>n+' '+(n===1?one:many);

  function renderFilm(film,t){
    const item=el('article','film');
    const href='https://myshelf.cloud/movie/'+Number(film.tmdb_id);
    const link=el('a','poster'); link.href=href; link.setAttribute('aria-label',film.title);
    const posterPath=safeImage(film.poster_path);
    if(posterPath){
      const img=el('img');
      img.src='https://image.tmdb.org/t/p/w342'+posterPath;
      img.alt=''; img.width=342; img.height=513; img.loading='lazy'; img.decoding='async';
      img.addEventListener('error',()=>img.replaceWith(el('span','placeholder','◈')),{once:true});
      link.append(img);
    }else{
      link.append(el('span','placeholder','◈'));
    }
    if(film.rating){
      const pill=el('span','rating-pill','★ '+film.rating+'/10');
      pill.setAttribute('aria-label',t.rating+': '+film.rating+'/10');
      link.append(pill);
    }
    const title=el('h3'), titleLink=el('a',null,film.title);
    titleLink.href=href; title.append(titleLink);
    const info=el('div','film-info');
    if(film.year)info.append(el('span','film-year',String(film.year)));
    if(film.year && film.rating)info.append(el('span','meta-sep','·'));
    if(film.rating){
      const rating=el('span','rating','★ '+film.rating);
      rating.setAttribute('aria-label',t.rating+': '+film.rating+'/10');
      info.append(rating);
    }
    item.append(link,title,info);
    return item;
  }

  function renderPeople(sectionId,labelId,headingId,countId,gridId,list,meta){
    const section=$(sectionId), grid=$(gridId);
    const items=Array.isArray(list)?list.filter(p=>p && Number.isSafeInteger(p.id) && p.id>0):[];
    section.hidden=!items.length;
    if(!items.length){grid.replaceChildren();return;}
    $(labelId).textContent=meta.eyebrow;
    $(headingId).textContent=meta.heading;
    $(countId).textContent=countLabel(items.length,meta.one,meta.many);
    grid.replaceChildren(...items.map(person=>{
      const displayName=person.name||'#'+person.id;
      const card=el('a','podium-card person-card');
      card.href='https://myshelf.cloud/person/'+Number(person.id);
      const avatar=el('div','person-avatar');
      const profilePath=safeImage(person.profile_path);
      if(profilePath){
        avatar.classList.add('has-photo');
        const img=el('img');
        img.src='https://image.tmdb.org/t/p/w185'+profilePath;
        img.alt=''; img.width=52; img.height=52; img.loading='lazy'; img.decoding='async';
        img.addEventListener('error',()=>{avatar.classList.remove('has-photo');img.replaceWith(el('span','avatar-monogram',monogram(displayName)));},{once:true});
        avatar.append(img);
      }else{
        avatar.append(el('span','avatar-monogram',monogram(displayName)));
      }
      const info=el('div','podium-info');
      info.append(el('strong',null,displayName),el('span',null,meta.role));
      const arrow=el('span','podium-arrow','→');
      arrow.setAttribute('aria-hidden','true');
      card.append(avatar,info,arrow);
      return card;
    }));
  }

  function renderStudios(list,t){
    const section=$('studios-section'), grid=$('studios');
    const items=Array.isArray(list)?list.filter(s=>s && Number.isSafeInteger(s.id) && s.id>0):[];
    section.hidden=!items.length;
    if(!items.length){grid.replaceChildren();return;}
    $('studios-label').textContent=t.studiosEyebrow;
    $('studios-heading').textContent=t.studiosHeading;
    $('studios-count').textContent=countLabel(items.length,t.studioOne,t.studioMany);
    grid.replaceChildren(...items.map(studio=>{
      const displayName=studio.name||'#'+studio.id;
      const card=el('article','podium-card studio-card');
      const emblem=el('div','studio-emblem');
      const logoPath=safeImage(studio.logo_path);
      if(logoPath){
        emblem.classList.add('has-logo');
        const img=el('img');
        img.src='https://image.tmdb.org/t/p/w185'+logoPath;
        img.alt=''; img.loading='lazy'; img.decoding='async';
        img.addEventListener('error',()=>{emblem.classList.remove('has-logo');img.replaceWith(el('span','studio-monogram',monogram(displayName)));},{once:true});
        emblem.append(img);
      }else{
        emblem.append(el('span','studio-monogram',monogram(displayName)));
      }
      const info=el('div','podium-info');
      info.append(el('strong',null,displayName),el('span',null,t.studioRole));
      card.append(emblem,info);
      return card;
    }));
  }

  function state(kind){const t=texts[locale]; $('profile').hidden=true; $('state').hidden=false; $('state-heading').textContent=t[kind]; $('state-text').textContent=t[kind+'Text']||''; $('retry').hidden=kind!=='error';}
  function render(v){
    const t=texts[locale];
    $('state').hidden=true; $('profile').hidden=false;
    $('name').textContent=v.display_name||t.defaultName; $('avatar').src='/u/_assets/avatars/'+v.avatar_id+'.svg';
    $('username').hidden=!v.username; $('username').textContent=v.username?'@'+v.username:'';
    $('badge').textContent=t.public; $('tagline').textContent=t.tagline;
    $('selection-label').textContent=t.selection; $('selection-heading').textContent=t.heading;
    $('selection-count').textContent=countLabel(v.films.length,t.filmOne,t.films);
    $('privacy').textContent=t.privacy; if($('invite-link'))$('invite-link').textContent=t.invite;
    $('empty').textContent=t.empty; $('empty').hidden=Boolean(v.films.length);
    $('films').replaceChildren(...v.films.map(film=>renderFilm(film,t)));
    $('counts').hidden=!v.counts; $('counts').replaceChildren();
    if(v.counts) ['total','watched','favorites','watchlist'].forEach((key,i)=>{const stat=el('div','stat'); stat.append(el('strong',null,v.counts[key]),el('span',null,t.counts[i])); $('counts').append(stat);});
    renderPeople('directors-section','directors-label','directors-heading','directors-count','directors',v.favorite_directors,{eyebrow:t.directorsEyebrow,heading:t.directorsHeading,role:t.directorRole,one:t.directorOne,many:t.directorMany});
    renderPeople('actors-section','actors-label','actors-heading','actors-count','actors',v.favorite_actors,{eyebrow:t.actorsEyebrow,heading:t.actorsHeading,role:t.actorRole,one:t.actorOne,many:t.actorMany});
    renderStudios(v.top_studios,t);
  }
  async function load(){controller?.abort(); controller=new AbortController(); const run=++epoch; const t=texts[locale]; document.documentElement.lang=locale; $('language').textContent=locale==='tr'?'English':'Türkçe'; $('footer-label').textContent=t.footer; if($('invite-link'))$('invite-link').textContent=t.invite; $('retry').textContent=t.retry;
    const match=location.pathname.match(/^\/u\/([a-z][a-z0-9_]{2,23}|[0-9a-f-]{36})$/i); if(!match){state('home');return;}state('loading');
    try{const response=await fetch('/u/_api/'+match[1].toLowerCase()+'?language='+locale,{cache:'no-store',signal:controller.signal}); if(run!==epoch)return; if(response.status===404){state('missing');return;}if(!response.ok)throw Error('Unavailable'); const value=await response.json(); if(run===epoch)render(value);}
    catch(error){if(error.name!=='AbortError' && run===epoch)state('error');}
  }
  $('language').addEventListener('click',()=>{locale=locale==='tr'?'en':'tr';load();}); $('retry').addEventListener('click',load);
  window.addEventListener('pageshow',load); window.addEventListener('pagehide',()=>controller?.abort());
  document.addEventListener('visibilitychange',()=>{if(!document.hidden)load();});
})();
