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
      viewShelf:'3D Shelf',viewPosters:'Posters',openFilm:'View film →',
      navFeed:'Feed',navDiscover:'Discover',navLibrary:'My library',navStats:'Stats',navForYou:'For you',navSocial:'Social',
      goHome:'Go to MyMovieList →',pillPublic:'✦ Public showcase',pillChosenOne:'chosen film',pillChosenMany:'chosen films',pillShelfOne:'custom shelf',pillShelfMany:'custom shelves',
      followerOne:'follower',followerMany:'followers',followingLabel:'following'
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
      viewShelf:'3D Raf',viewPosters:'Afişler',openFilm:'İncele →',
      navFeed:'Akış',navDiscover:'Keşfet',navLibrary:'Kütüphanem',navStats:'İstatistikler',navForYou:'Sana özel',navSocial:'Sosyal',
      goHome:'Ana sayfaya dön →',pillPublic:'✦ Herkese açık vitrin',pillChosenOne:'seçili film',pillChosenMany:'seçili film',pillShelfOne:'özel raf',pillShelfMany:'özel raf',
      followerOne:'takipçi',followerMany:'takipçi',followingLabel:'takip'
    }
  };
  const el=(tag,className,text)=>{const node=document.createElement(tag); if(className)node.className=className; if(text!=null)node.textContent=text; return node;};
  const FLAG_SHAPES={
    TR:[['rect',{width:24,height:16,fill:'#E30A17'}],['circle',{cx:10,cy:8,r:4.2,fill:'#FFF'}],['circle',{cx:11.1,cy:8,r:3.35,fill:'#E30A17'}],['polygon',{points:'15.2,8 16.6,8.5 15.8,9.7 15.8,8.2 17.1,7.5 15.7,7.5 15.2,6.2 14.8,7.5 13.4,7.5 14.5,8.3 14.1,9.7',fill:'#FFF'}]],
    US:[['rect',{width:24,height:16,fill:'#B22234'}],['rect',{y:2,width:24,height:2,fill:'#FFF'}],['rect',{y:6,width:24,height:2,fill:'#FFF'}],['rect',{y:10,width:24,height:2,fill:'#FFF'}],['rect',{y:14,width:24,height:2,fill:'#FFF'}],['rect',{width:11,height:9,fill:'#3C3B6E'}]],
    GB:[['rect',{width:24,height:16,fill:'#012169'}],['path',{d:'M0,0 L24,16 M24,0 L0,16',stroke:'#FFF','stroke-width':3}],['path',{d:'M0,0 L24,16 M24,0 L0,16',stroke:'#C8102E','stroke-width':1.4}],['path',{d:'M12,0 V16 M0,8 H24',stroke:'#FFF','stroke-width':4.6}],['path',{d:'M12,0 V16 M0,8 H24',stroke:'#C8102E','stroke-width':2.6}]],
    DE:[['rect',{width:24,height:5.4,fill:'#111'}],['rect',{y:5.3,width:24,height:5.4,fill:'#DD0000'}],['rect',{y:10.7,width:24,height:5.3,fill:'#FFCE00'}]],
    FR:[['rect',{width:8,height:16,fill:'#0055A4'}],['rect',{x:8,width:8,height:16,fill:'#FFF'}],['rect',{x:16,width:8,height:16,fill:'#EF4135'}]],
    IT:[['rect',{width:8,height:16,fill:'#009246'}],['rect',{x:8,width:8,height:16,fill:'#FFF'}],['rect',{x:16,width:8,height:16,fill:'#CE2B37'}]],
    ES:[['rect',{width:24,height:16,fill:'#AA151B'}],['rect',{y:4,width:24,height:8,fill:'#F1BF00'}],['rect',{x:5,y:6,width:3,height:4,rx:.6,fill:'#AA151B'}]],
    NL:[['rect',{width:24,height:5.4,fill:'#AE1C28'}],['rect',{y:5.3,width:24,height:5.4,fill:'#FFF'}],['rect',{y:10.7,width:24,height:5.3,fill:'#21468B'}]],
    BE:[['rect',{width:8,height:16,fill:'#111'}],['rect',{x:8,width:8,height:16,fill:'#FAE042'}],['rect',{x:16,width:8,height:16,fill:'#ED2939'}]],
    CH:[['rect',{width:24,height:16,fill:'#D52B1E'}],['rect',{x:10.2,y:3.5,width:3.6,height:9,fill:'#FFF'}],['rect',{x:7.5,y:6.2,width:9,height:3.6,fill:'#FFF'}]],
    AT:[['rect',{width:24,height:5.4,fill:'#ED2939'}],['rect',{y:5.3,width:24,height:5.4,fill:'#FFF'}],['rect',{y:10.7,width:24,height:5.3,fill:'#ED2939'}]],
    SE:[['rect',{width:24,height:16,fill:'#006AA7'}],['rect',{x:7,width:3.2,height:16,fill:'#FECC00'}],['rect',{y:6.4,width:24,height:3.2,fill:'#FECC00'}]],
    NO:[['rect',{width:24,height:16,fill:'#BA0C2F'}],['rect',{x:6.4,width:4.4,height:16,fill:'#FFF'}],['rect',{y:5.8,width:24,height:4.4,fill:'#FFF'}],['rect',{x:7.5,width:2.2,height:16,fill:'#00205B'}],['rect',{y:6.9,width:24,height:2.2,fill:'#00205B'}]],
    DK:[['rect',{width:24,height:16,fill:'#C60C30'}],['rect',{x:7.2,width:2.8,height:16,fill:'#FFF'}],['rect',{y:6.6,width:24,height:2.8,fill:'#FFF'}]],
    FI:[['rect',{width:24,height:16,fill:'#FFF'}],['rect',{x:6.8,width:3.6,height:16,fill:'#003580'}],['rect',{y:6.2,width:24,height:3.6,fill:'#003580'}]],
    PL:[['rect',{width:24,height:8,fill:'#FFF'}],['rect',{y:8,width:24,height:8,fill:'#DC143C'}]],
    CZ:[['rect',{width:24,height:8,fill:'#FFF'}],['rect',{y:8,width:24,height:8,fill:'#D7141A'}],['polygon',{points:'0,0 11,8 0,16',fill:'#11457E'}]],
    GR:[['rect',{width:24,height:16,fill:'#0D5EAF'}],['rect',{y:2,width:24,height:1.8,fill:'#FFF'}],['rect',{y:5.6,width:24,height:1.8,fill:'#FFF'}],['rect',{y:9.2,width:24,height:1.8,fill:'#FFF'}],['rect',{y:12.8,width:24,height:1.8,fill:'#FFF'}],['rect',{width:9.5,height:9,fill:'#0D5EAF'}],['rect',{x:3.9,width:1.7,height:9,fill:'#FFF'}],['rect',{y:3.6,width:9.5,height:1.7,fill:'#FFF'}]],
    PT:[['rect',{width:9.5,height:16,fill:'#006600'}],['rect',{x:9.5,width:14.5,height:16,fill:'#FF0000'}],['circle',{cx:9.5,cy:8,r:3,fill:'#FFCC00'}],['circle',{cx:9.5,cy:8,r:1.8,fill:'#FF0000'}]],
    IE:[['rect',{width:8,height:16,fill:'#169B62'}],['rect',{x:8,width:8,height:16,fill:'#FFF'}],['rect',{x:16,width:8,height:16,fill:'#FF883E'}]],
    UA:[['rect',{width:24,height:8,fill:'#005BBB'}],['rect',{y:8,width:24,height:8,fill:'#FFD500'}]],
    RU:[['rect',{width:24,height:5.4,fill:'#FFF'}],['rect',{y:5.3,width:24,height:5.4,fill:'#0039A6'}],['rect',{y:10.7,width:24,height:5.3,fill:'#D52B1E'}]],
    RO:[['rect',{width:8,height:16,fill:'#002B7F'}],['rect',{x:8,width:8,height:16,fill:'#FCD116'}],['rect',{x:16,width:8,height:16,fill:'#CE1126'}]],
    BG:[['rect',{width:24,height:5.4,fill:'#FFF'}],['rect',{y:5.3,width:24,height:5.4,fill:'#00966E'}],['rect',{y:10.7,width:24,height:5.3,fill:'#D62612'}]],
    HU:[['rect',{width:24,height:5.4,fill:'#CD2A3E'}],['rect',{y:5.3,width:24,height:5.4,fill:'#FFF'}],['rect',{y:10.7,width:24,height:5.3,fill:'#436F4D'}]],
    AZ:[['rect',{width:24,height:5.4,fill:'#00B5E2'}],['rect',{y:5.3,width:24,height:5.4,fill:'#EF3340'}],['rect',{y:10.7,width:24,height:5.3,fill:'#509E2F'}],['circle',{cx:11.4,cy:8,r:2,fill:'#FFF'}],['circle',{cx:12,cy:8,r:1.5,fill:'#EF3340'}],['circle',{cx:13.8,cy:8,r:.7,fill:'#FFF'}]],
    CA:[['rect',{width:6,height:16,fill:'#FF0000'}],['rect',{x:6,width:12,height:16,fill:'#FFF'}],['rect',{x:18,width:6,height:16,fill:'#FF0000'}],['polygon',{points:'12,3.5 13.2,6.5 15.5,6.2 14,8.6 15,10 12.6,9.8 12.6,12.5 11.4,12.5 11.4,9.8 9,10 10,8.6 8.5,6.2 10.8,6.5',fill:'#FF0000'}]],
    MX:[['rect',{width:8,height:16,fill:'#006847'}],['rect',{x:8,width:8,height:16,fill:'#FFF'}],['rect',{x:16,width:8,height:16,fill:'#CE1126'}],['circle',{cx:12,cy:8,r:1.8,fill:'#8B5A2B'}]],
    BR:[['rect',{width:24,height:16,fill:'#009C3B'}],['polygon',{points:'12,2 21.5,8 12,14 2.5,8',fill:'#FFDF00'}],['circle',{cx:12,cy:8,r:3.4,fill:'#002776'}]],
    AR:[['rect',{width:24,height:5.4,fill:'#74ACDF'}],['rect',{y:5.3,width:24,height:5.4,fill:'#FFF'}],['rect',{y:10.7,width:24,height:5.3,fill:'#74ACDF'}],['circle',{cx:12,cy:8,r:1.7,fill:'#F6B40E'}]],
    JP:[['rect',{width:24,height:16,fill:'#FFF'}],['circle',{cx:12,cy:8,r:4.5,fill:'#BC002D'}]],
    KR:[['rect',{width:24,height:16,fill:'#FFF'}],['circle',{cx:12,cy:8,r:3.8,fill:'#CD2E3A'}],['path',{d:'M8.2,8 A3.8,3.8 0 0,0 15.8,8 A1.9,1.9 0 0,1 12,8 A1.9,1.9 0 0,0 8.2,8 Z',fill:'#0047A0'}]],
    CN:[['rect',{width:24,height:16,fill:'#DE2910'}],['polygon',{points:'4.5,3 5.2,5 7.2,5 5.6,6.1 6.2,8 4.5,6.8 2.8,8 3.4,6.1 1.8,5 3.8,5',fill:'#FFDE00'}]],
    IN:[['rect',{width:24,height:5.4,fill:'#FF9933'}],['rect',{y:5.3,width:24,height:5.4,fill:'#FFF'}],['rect',{y:10.7,width:24,height:5.3,fill:'#138808'}],['circle',{cx:12,cy:8,r:1.8,fill:'none',stroke:'#000080','stroke-width':.8}]],
    AU:[['rect',{width:24,height:16,fill:'#00008B'}],['rect',{width:11,height:7.5,fill:'#012169'}],['path',{d:'M5.5,0 V7.5 M0,3.75 H11',stroke:'#FFF','stroke-width':2.4}],['path',{d:'M5.5,0 V7.5 M0,3.75 H11',stroke:'#C8102E','stroke-width':1.2}],['circle',{cx:17.5,cy:5,r:1,fill:'#FFF'}],['circle',{cx:17.5,cy:11.5,r:1,fill:'#FFF'}]],
  };
  function makeFlagNode(code){
    if(typeof code!=='string' || !/^[A-Z]{2}$/.test(code))return null;
    let label=code;
    try{label=new Intl.DisplayNames([locale],{type:'region'}).of(code) || code;}catch{}
    const shapes=FLAG_SHAPES[code];
    if(!shapes){
      const pill=el('span','country-flag country-flag-lg is-code-pill',code);
      pill.title=label; pill.setAttribute('aria-label',label);
      return pill;
    }
    const wrap=el('span','country-flag country-flag-lg');
    wrap.title=label; wrap.setAttribute('aria-label',label); wrap.setAttribute('role','img');
    const ns='http://www.w3.org/2000/svg';
    const svg=document.createElementNS(ns,'svg');
    svg.setAttribute('viewBox','0 0 24 16'); svg.setAttribute('aria-hidden','true'); svg.setAttribute('focusable','false');
    for(const [tag,attrs] of shapes){
      const s=document.createElementNS(ns,tag);
      for(const [k,val] of Object.entries(attrs))s.setAttribute(k,String(val));
      svg.append(s);
    }
    wrap.append(svg);
    return wrap;
  }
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
    grid.replaceChildren(...items.map((person,idx)=>{
      const displayName=person.name||'#'+person.id;
      const card=el('a','podium-card person-card'+(idx<3?' podium-rank-'+(idx+1):''));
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
      if(idx<3)avatar.append(el('i','podium-rank-pip','#'+(idx+1)));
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
      if(!item.classList.contains('is-open')){
        event.preventDefault();
        const row=item.closest('.shelf-row-3d');
        row?.querySelectorAll('.book-card.is-open').forEach(o=>{if(o!==item)o.classList.remove('is-open');});
        item.classList.add('is-open');
        return;
      }
      if(!event.target.closest('a'))location.assign(href);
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

  function syncChrome(t){
    document.documentElement.lang=locale;
    $('language').textContent=locale==='tr'?'English':'Türkçe';
    $('footer-label').textContent=t.footer;
    if($('invite-link'))$('invite-link').textContent=t.invite;
    $('retry').textContent=t.retry;
    if($('state-home-link'))$('state-home-link').textContent=t.goHome;
    const navMap=[['nav-feed',t.navFeed],['nav-discover',t.navDiscover],['nav-library',t.navLibrary],['nav-stats',t.navStats],['nav-foryou',t.navForYou],['nav-social',t.navSocial]];
    for(const [id,label] of navMap){const node=$(id); if(node)node.textContent=label;}
    syncViewButtons(t);
  }

  function applyProfileBackdrop(v){
    const pageWrap=$('page-backdrop'), pageImg=$('page-backdrop-img');
    const hero=$('profile-hero'), heroWrap=$('hero-backdrop'), heroImg=$('hero-backdrop-img');
    const pool=[...(Array.isArray(v?.films)?v.films:[]),...((Array.isArray(v?.shelves)?v.shelves:[]).flatMap(sh=>sh.films||[]))];
    let src=null, isPoster=false;
    for(const f of pool){
      const bp=safeImage(f?.backdrop_path);
      if(bp){src='https://image.tmdb.org/t/p/w1280'+bp;break;}
    }
    if(!src){
      for(const f of pool){
        const pp=safeImage(f?.poster_path);
        if(pp){src='https://image.tmdb.org/t/p/w500'+pp;isPoster=true;break;}
      }
    }
    if(src && pageWrap && pageImg){
      pageImg.src=src;
      pageImg.classList.toggle('is-poster-fallback',isPoster);
      pageWrap.hidden=false;
      document.body.classList.add('has-cinema-backdrop');
    }else if(pageWrap){
      pageWrap.hidden=true;
      document.body.classList.remove('has-cinema-backdrop');
    }
    if(src && hero && heroWrap && heroImg){
      heroImg.src=src;
      heroImg.classList.toggle('is-poster-fallback',isPoster);
      heroWrap.hidden=false;
      hero.classList.add('has-hero-backdrop');
    }else if(hero && heroWrap){
      heroWrap.hidden=true;
      hero.classList.remove('has-hero-backdrop');
    }
  }

  function state(kind){
    const t=texts[locale];
    applyProfileBackdrop(null);
    $('profile').hidden=true;
    $('state').hidden=false;
    $('state-heading').textContent=t[kind];
    $('state-text').textContent=t[kind+'Text']||'';
    $('retry').hidden=kind!=='error';
    if($('state-home-link'))$('state-home-link').hidden=(kind==='loading');
  }
  function render(v){
    lastData=v;
    const t=texts[locale];
    applyProfileBackdrop(v);
    $('state').hidden=true; $('profile').hidden=false;
    const nameEl=$('name');
    nameEl.className='profile-name-row';
    const nameNodes=[el('span',null,v.display_name||t.defaultName)];
    const flagNode=makeFlagNode(v.country_code);
    if(flagNode)nameNodes.push(flagNode);
    nameEl.replaceChildren(...nameNodes);
    $('avatar').src='/u/_assets/avatars/'+v.avatar_id+'.svg';
    $('username').hidden=!v.username; $('username').textContent=v.username?'@'+v.username:'';
    const followRow=$('follow-row');
    if(followRow){
      if(v.follow_counts && Number.isSafeInteger(v.follow_counts.followers) && Number.isSafeInteger(v.follow_counts.following)){
        const fmt=n=>{try{return new Intl.NumberFormat(locale==='tr'?'tr-TR':'en-US').format(n);}catch{return String(n);}};
        const fItem=el('span','profile-follow-stat');
        fItem.append(el('strong',null,fmt(v.follow_counts.followers)),el('span',null,v.follow_counts.followers===1?t.followerOne:t.followerMany));
        const iItem=el('span','profile-follow-stat');
        iItem.append(el('strong',null,fmt(v.follow_counts.following)),el('span',null,t.followingLabel));
        followRow.replaceChildren(fItem,iItem);
        followRow.hidden=false;
      }else{
        followRow.replaceChildren();
        followRow.hidden=true;
      }
    }
    $('badge').textContent='MYMOVIELIST · '+t.public;
    $('tagline').textContent=v.bio||t.tagline;
    $('tagline').classList.toggle('has-custom-bio',Boolean(v.bio));
    const badges=$('hero-badges');
    if(badges){
      const pills=[el('span','hero-pill',t.pillPublic)];
      if(v.films.length)pills.push(el('span','hero-pill','🎬 '+countLabel(v.films.length,t.pillChosenOne,t.pillChosenMany)));
      const shelfCount=(Array.isArray(v.shelves)?v.shelves.filter(sh=>sh?.films?.length):[]).length;
      if(shelfCount)pills.push(el('span','hero-pill','◈ '+countLabel(shelfCount,t.pillShelfOne,t.pillShelfMany)));
      badges.replaceChildren(...pills);
    }
    $('selection-label').textContent=t.selection; $('selection-heading').textContent=t.heading;
    $('selection-count').textContent=countLabel(v.films.length,t.filmOne,t.films);
    syncChrome(t);
    $('privacy').textContent=t.privacy;
    $('empty').textContent=t.empty; $('empty').hidden=Boolean(v.films.length || (v.shelves && v.shelves.length));
    renderFilmCollection($('films'),v.films,t,featuredMode);
    renderShelves(v.shelves,t);
    $('counts').hidden=!v.counts; $('counts').replaceChildren();
    if(v.counts) ['total','watched','favorites','watchlist'].forEach((key,i)=>{const stat=el('div','stat stat-tone-'+key); stat.append(el('span',null,t.counts[i]),el('strong',null,v.counts[key])); $('counts').append(stat);});
    renderPeople('directors-section','directors-label','directors-heading','directors-count','directors',v.favorite_directors,{eyebrow:t.directorsEyebrow,heading:t.directorsHeading,role:t.directorRole,one:t.directorOne,many:t.directorMany});
    renderPeople('actors-section','actors-label','actors-heading','actors-count','actors',v.favorite_actors,{eyebrow:t.actorsEyebrow,heading:t.actorsHeading,role:t.actorRole,one:t.actorOne,many:t.actorMany});
    renderStudios(v.top_studios,t);
  }
  async function load({silent=false}={}){
    controller?.abort(); controller=new AbortController();
    const run=++epoch; const t=texts[locale];
    syncChrome(t);
    const match=location.pathname.match(/^\/u\/([a-z][a-z0-9_]{2,23}|[0-9a-f-]{36})$/i);
    if(!match){state('home');return;}
    if(!silent || !lastData)state('loading');
    try{
      const response=await fetch('/u/_api/'+match[1].toLowerCase()+'?language='+locale,{cache:'no-store',signal:controller.signal});
      if(run!==epoch)return;
      if(response.status===404){lastData=null;state('missing');return;}
      if(!response.ok)throw Error('Unavailable');
      const value=await response.json();
      if(run===epoch)render(value);
    }catch(error){
      if(error.name!=='AbortError' && run===epoch && (!silent || !lastData))state('error');
    }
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
  $('language').addEventListener('click',()=>{locale=locale==='tr'?'en':'tr';load({silent:Boolean(lastData)});});
  $('retry').addEventListener('click',()=>load());
  window.addEventListener('pageshow',()=>{if(!lastData)load();});
  window.addEventListener('pagehide',()=>controller?.abort());
  load();
})();
