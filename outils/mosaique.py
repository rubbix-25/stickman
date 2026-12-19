"""Mosaïque de contrôle de toutes les têtes découpées (pictures/mosaique.png, reste sur ce PC).

Lancement (Python avec Pillow, par ex. celui d'Inkscape) : python outils/mosaique.py <dossier pour les images par personne>
"""
import json,os,sys,unicodedata
from PIL import Image, ImageDraw, ImageFont
L=json.load(open('tetes/liste.json',encoding='utf-8')); R=json.load(open('pictures/roles.json',encoding='utf-8'))
EXT=('.png','.jpg','.jpeg','.webp')
police=lambda t: ImageFont.truetype('C:/Windows/Fonts/segoeuib.ttf',t)
C,T,PAD=8,190,10
def damier(w,h):
    im=Image.new('RGB',(w,h),(225,240,228)); d=ImageDraw.Draw(im)
    for y in range(0,h,16):
        for x in range(0,w,16):
            if (x//16+y//16)%2: d.rectangle((x,y,x+15,y+15),fill=(205,228,210))
    return im
slug=lambda s: ''.join(c for c in unicodedata.normalize('NFD',s) if unicodedata.category(c)!='Mn').lower()
blocs=[]
for nom in [p for p in sorted(os.listdir('pictures/people')) if os.path.isdir('pictures/people/'+p)]:
    code=slug(nom); rp=R.get(nom,{})
    photos=[f for f in sorted(os.listdir('pictures/people/'+nom)) if f.lower().endswith(EXT) and not f.lower().startswith('player')]
    tuiles=[(code+'-joueur.webp','JOUEUR')]
    for i,f in enumerate(photos):
        roles=[r for r in ('yeux','bouche','ha','he','ho') if f in rp.get(r,[])]
        tuiles.append((f'{code}-{i}.webp',' · '.join({'yeux':'laser yeux','bouche':'laser bouche','ha':'HA','he':'HE','ho':'HO'}[r] for r in roles) or 'expression'))
    lignes=(len(tuiles)+C-1)//C; h=50+lignes*(T+30)
    im=damier(C*T+(C+1)*PAD,h); d=ImageDraw.Draw(im); d.rectangle((0,0,im.width,40),fill=(27,27,27)); d.text((14,6),nom,font=police(24),fill=(255,255,255))
    for k,(f,lab) in enumerate(tuiles):
        x=PAD+(k%C)*(T+PAD); y=50+(k//C)*(T+30)
        if os.path.exists('tetes/'+f):
            t=Image.open('tetes/'+f).convert('RGBA').resize((T,T),Image.LANCZOS); im.paste(t,(x,y),t)
        else: d.text((x+20,y+80),'manquante',font=police(18),fill=(200,0,0))
        coul=(37,99,235) if lab=='JOUEUR' else (180,40,40) if 'laser' in lab else (160,110,0) if lab!='expression' else (90,90,90)
        d.text((x+2,y+T+3),lab,font=police(15),fill=coul); d.text((x+T-60,y+T+5),f.split('-')[-1].replace('.webp',''),font=police(12),fill=(110,110,110))
    blocs.append((nom,im))
W=max(b.width for _,b in blocs); H=sum(b.height+12 for _,b in blocs)
M=Image.new('RGB',(W,H),(255,255,255)); y=0
for nom,b in blocs:
    M.paste(b,(0,y)); y+=b.height+12
    b.save(sys.argv[1]+'/m_'+slug(nom)+'.png')
M.save('pictures/mosaique.png'); print(M.size, len(blocs))
