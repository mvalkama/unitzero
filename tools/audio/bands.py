# band balance (dB rel. total) for first T seconds of rendered wavs: bands.py name... | T=0.5
import numpy as np, sys, os
d=os.path.join(os.path.dirname(os.path.abspath(__file__)),'../../node_modules/.cache/mechaudio/'); T=float(os.environ.get('T','1'))
B=[20,60,150,400,1000,2500,6000,20000]; print(' '*20,*[f'{b:>6}' for b in B[:-1]],'  crest')
for n in sys.argv[1:]:
    r=open(d+n+'.wav','rb').read(); ch=int.from_bytes(r[22:24],'little'); x=np.frombuffer(r[44:],'<f4').reshape(-1,ch).mean(1)[:int(T*48000)]
    s=np.abs(np.fft.rfft(x))**2; f=np.fft.rfftfreq(len(x),1/48000); t=s.sum()
    print(f'{n:20}',*[f'{10*np.log10(s[(f>=a)&(f<b)].sum()/t+1e-9):6.1f}' for a,b in zip(B,B[1:])],f'{20*np.log10(np.abs(x).max()/np.sqrt((x**2).mean())):6.1f}')
