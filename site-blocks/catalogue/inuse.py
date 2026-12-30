"""The machines at work: on the counters of compose.py, for the fourth page of each catalogue."""
import sys; sys.argv=['x']
import numpy as np, studio as S, compose as C
MM=S.MM; cut=34; h=226; T=lambda k:C.J(f'plate-{k}.json')['back'][1]/100*1340/1240*1654; B=C.back; st=C.stand; sh=lambda a:a[round(cut*C.PX):]
ONLY=__import__('os').environ.get('ONLY','').split()
def use(n,a):
    if ONLY and n not in ONLY: return
    a=np.asarray(a,float)[:round(186*MM)]; Y=np.arange(a.shape[0])/a.shape[0]; v=np.clip((Y-.70)/.30,0,1)**1.3; u=np.clip(1-Y/.40,0,1)**1.1*.80; a=((a-128)*1.06+118)*(1-u)[:,None,None]; a=a*(1-v)[:,None,None]+np.array([9,10,13])*v[:,None,None]; S.jpg(a,n+'-use.jpg',88)
use('tx101',sh(st(B('p101',h),'tx101',827,1600,900,T('p101'),.75))); use('tx102',sh(st(B('p102',h),'tx102',827,1600,960,T('p102')))); use('tx103',sh(st(B('p103',h),'tx103b',827,1620,700,T('p103'))))
use('scan',sh(C.scan(B('pscan',h),T('pscan')))); use('td302',sh(st(B('p102',h)[:,::-1].copy(),'td302',827,1620,1000,T('p102')))); use('tx501',sh(st(B('p101',h),'tx501',860,1650,690,T('p101'),.7)))
use('td301',sh(st(B('p102',h)[:,::-1].copy(),'td301',827,1560,1180,T('p102')))); use('tx202',sh(st(B('pdraw',h),'tx202',850,1640,680,T('pdraw')))); use('tx401l',sh(st(B('p102',h),'tx401l',827,1610,920,T('p102'))))
use('tx201',sh(st(B('pscan',h),'tx201',850,1640,640,T('pscan'))))
