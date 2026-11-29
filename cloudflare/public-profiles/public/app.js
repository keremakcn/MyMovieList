(() => {
  const $=id=>document.getElementById(id);
  const SAFE_IMAGE=/^\/[A-Za-z0-9_-]+\.(jpg|jpeg|png|webp)$/i;
  let locale=navigator.language?.toLowerCase().startsWith('tr')?'tr':'en', epoch=0, controller, lastData=null;
  let featuredMode='posters', shelvesMode='shelf';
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
      studiosEyebrow:'PRODUCTION HOUSES',studiosHeading:'Top Studios',studioRole:'Studio',studioOne:'studio',studioMany:'studios',
      shelvesEyebrow:'CURATED SHELVES',shelvesHeading:'Shared Shelves',shelfOne:'shelf',shelfMany:'shelves',
      viewShelf:'3D Shelf',viewPosters:'Posters',openFilm:'View film →'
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
      studiosEyebrow:'YAPIM STÜDYOLARI',studiosHeading:'Öne Çıkan Stüdyolar',studioRole:'Stüdyo',studioOne:'stüdyo',studioMany:'stüdyo',
      shelvesEyebrow:'ÖZEL RAFLAR',shelvesHeading:'Sergilenen Raflar',shelfOne:'raf',shelfMany:'raf',
      viewShelf:'3D Raf',viewPosters:'Afişler',openFilm:'İncele →'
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

  function renderBookCard(film,index,t){
    const item=el('article','book-card');
    const href='https://myshelf.cloud/movie/'+Number(film.tmdb_id);
    const posterPath=safeImage(film.poster_path);
    const backdropPath=safeImage(film.backdrop_path)||posterPath;
    if(backdropPath){
      const bgWrap=el('div','book-bg'); bgWrap.setAttribute('aria-hidden','true');
      const bgImg=el('img'); bgImg.src='https://image.tmdb.org/t/p/'+(safeImage(film.backdrop_path)?'w780':'w342')+backdropPath;
      bgImg.alt=''; bgImg.loading='lazy'; bgImg.decoding='async';
      bgWrap.append(bgImg); item.append(bgWrap);
    }
    const spine=el('div','book-spine');
    if(posterPath){
      spine.classList.add('has-art');
      const sImg=el('img'); sImg.src='https://image.tmdb.org/t/p/w185'+posterPath;
      sImg.alt=''; sImg.loading='lazy'; sImg.decoding='async';
      spine.append(sImg);
    }
    spine.append(el('span','book-num','#'+String(index+1).padStart(2,'0')));
    spine.append(el('span','book-spine-title',film.title||'#'+film.tmdb_id));
    const foot=el('span','book-spine-foot');
    if(film.rating)foot.append(el('span','book-spine-star','★'+film.rating));
    foot.append(el('span',null,film.year?String(film.year):'—'));
    spine.append(foot);

    const open=el('div','book-open');
    const cover=el('a','book-cover'); cover.href=href; cover.setAttribute('aria-label',film.title||'#'+film.tmdb_id);
    if(posterPath){
      const pImg=el('img'); pImg.src='https://image.tmdb.org/t/p/w342'+posterPath;
      pImg.alt=''; pImg.loading='lazy'; pImg.decoding='async';
      pImg.addEventListener('error',()=>pImg.replaceWith(el('span','placeholder','◈')),{once:true});
      cover.append(pImg);
    }else{
      cover.append(el('span','placeholder','◈'));
    }
    const details=el('div','book-details');
    const h3=el('h3'), tLink=el('a',null,film.title||'#'+film.tmdb_id);
    tLink.href=href; h3.append(tLink);
    const meta=el('div','book-meta');
    if(film.year)meta.append(el('span',null,String(film.year)));
    if(film.rating){
      const r=el('span','book-rating','★ '+film.rating+'/10');
      r.setAttribute('aria-label',t.rating+': '+film.rating+'/10');
      meta.append(r);
    }
    const openLink=el('a','book-open-link',t.openFilm); openLink.href=href;
    details.append(h3,meta,openLink);
    open.append(cover,details);
    item.append(spine,open);
    item.addEventListener('click',event=>{
      if(event.target.closest('a') && item.classList.contains('is-open'))return;
      if(!item.classList.contains('is-open')){
        event.preventDefault();
        const row=item.closest('.shelf-row-3d');
        row?.querySelectorAll('.book-card.is-open').forEach(o=>{if(o!==item)o.classList.remove('is-open');});
        item.classList.add('is-open');
      }
    });
    return item;
  }

  function renderFilmCollection(container,list,t,mode){
    const items=Array.isArray(list)?list:[];
    if(mode==='posters'){
      container.className='films';
      container.replaceChildren(...items.map(film=>renderFilm(film,t)));
      return;
    }
    container.className='shelf-3d';
    const perRow=window.innerWidth<=540?6:window.innerWidth<=900?9:12;
    const rows=[];
    for(let i=0;i<items.length;i+=perRow){
      const row=el('div','shelf-row-3d');
      const slice=items.slice(i,i+perRow);
      slice.forEach((film,idx)=>row.append(renderBookCard(film,i+idx,t)));
      rows.push(row);
    }
    container.replaceChildren(...rows);
  }

  function renderShelves(list,t){
    const section=$('shelves-section'), stack=$('shelves');
    const items=Array.isArray(list)?list.filter(sh=>sh && typeof sh.name==='string' && Array.isArray(sh.films) && sh.films.length):[];
    section.hidden=!items.length;
    if(!items.length){stack.replaceChildren();return;}
    $('shelves-label').textContent=t.shelvesEyebrow;
    $('shelves-heading').textContent=t.shelvesHeading;
    $('shelves-count').textContent=countLabel(items.length,t.shelfOne,t.shelfMany);
    stack.replaceChildren(...items.map(sh=>{
      const block=el('div','shared-shelf-block');
      const head=el('div','shared-shelf-head');
      const titleWrap=el('div','shared-shelf-title');
      const plaque=el('span','shared-shelf-plaque','◈'); plaque.setAttribute('aria-hidden','true');
      titleWrap.append(plaque,el('h3',null,sh.name));
      head.append(titleWrap,el('span','shared-shelf-count',countLabel(sh.films.length,t.filmOne,t.films)));
      const body=el('div');
      renderFilmCollection(body,sh.films,t,shelvesMode);
      block.append(head,body);
      return block;
    }));
  }

  function syncViewButtons(t){
    const pairs=[
      ['view-featured-posters',t.viewPosters,featuredMode==='posters'],
      ['view-featured-shelf',t.viewShelf,featuredMode==='shelf'],
      ['view-shelves-shelf',t.viewShelf,shelvesMode==='shelf'],
      ['view-shelves-posters',t.viewPosters,shelvesMode==='posters']
    ];
    for(const [id,label,on] of pairs){
      const btn=$(id);
      if(btn){btn.textContent=label;btn.setAttribute('aria-pressed',String(on));}
    }
  }

  function state(kind){const t=texts[locale]; $('profile').hidden=true; $('state').hidden=false; $('state-heading').textContent=t[kind]; $('state-text').textContent=t[kind+'Text']||''; $('retry').hidden=kind!=='error';}
  function render(v){
    lastData=v;
    const t=texts[locale];
    $('state').hidden=true; $('profile').hidden=false;
    $('name').textContent=v.display_name||t.defaultName; $('avatar').src='/u/_assets/avatars/'+v.avatar_id+'.svg';
    $('username').hidden=!v.username; $('username').textContent=v.username?'@'+v.username:'';
    $('badge').textContent=t.public; $('tagline').textContent=t.tagline;
    $('selection-label').textContent=t.selection; $('selection-heading').textContent=t.heading;
    $('selection-count').textContent=countLabel(v.films.length,t.filmOne,t.films);
    syncViewButtons(t);
    $('privacy').textContent=t.privacy; if($('invite-link'))$('invite-link').textContent=t.invite;
    $('empty').textContent=t.empty; $('empty').hidden=Boolean(v.films.length || (v.shelves && v.shelves.length));
    renderFilmCollection($('films'),v.films,t,featuredMode);
    renderShelves(v.shelves,t);
    $('counts').hidden=!v.counts; $('counts').replaceChildren();
    if(v.counts) ['total','watched','favorites','watchlist'].forEach((key,i)=>{const stat=el('div','stat'); stat.append(el('strong',null,v.counts[key]),el('span',null,t.counts[i])); $('counts').append(stat);});
    renderPeople('directors-section','directors-label','directors-heading','directors-count','directors',v.favorite_directors,{eyebrow:t.directorsEyebrow,heading:t.directorsHeading,role:t.directorRole,one:t.directorOne,many:t.directorMany});
    renderPeople('actors-section','actors-label','actors-heading','actors-count','actors',v.favorite_actors,{eyebrow:t.actorsEyebrow,heading:t.actorsHeading,role:t.actorRole,one:t.actorOne,many:t.actorMany});
    renderStudios(v.top_studios,t);
  }
  async function load(){controller?.abort(); controller=new AbortController(); const run=++epoch; const t=texts[locale]; document.documentElement.lang=locale; $('language').textContent=locale==='tr'?'English':'Türkçe'; $('footer-label').textContent=t.footer; if($('invite-link'))$('invite-link').textContent=t.invite; $('retry').textContent=t.retry; syncViewButtons(t);
    const match=location.pathname.match(/^\/u\/([a-z][a-z0-9_]{2,23}|[0-9a-f-]{36})$/i); if(!match){state('home');return;}state('loading');
    try{const response=await fetch('/u/_api/'+match[1].toLowerCase()+'?language='+locale,{cache:'no-store',signal:controller.signal}); if(run!==epoch)return; if(response.status===404){state('missing');return;}if(!response.ok)throw Error('Unavailable'); const value=await response.json(); if(run===epoch)render(value);}
    catch(error){if(error.name!=='AbortError' && run===epoch)state('error');}
  }
  ['view-featured-posters','view-featured-shelf','view-shelves-shelf','view-shelves-posters'].forEach(id=>{
    $(id)?.addEventListener('click',event=>{
      const btn=event.currentTarget;
      if(btn.dataset.target==='featured')featuredMode=btn.dataset.view;
      else shelvesMode=btn.dataset.view;
      if(lastData)render(lastData);
    });
  });
  document.addEventListener('click',event=>{
    if(!event.target.closest('.book-card')){
      document.querySelectorAll('.book-card.is-open').forEach(el=>el.classList.remove('is-open'));
    }
  });
  $('language').addEventListener('click',()=>{locale=locale==='tr'?'en':'tr';load();}); $('retry').addEventListener('click',load);
  window.addEventListener('pageshow',load); window.addEventListener('pagehide',()=>controller?.abort());
  document.addEventListener('visibilitychange',()=>{if(!document.hidden)load();});
})();
