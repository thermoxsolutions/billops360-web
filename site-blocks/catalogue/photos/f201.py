exec(open('final.py').read().split('# TX101')[0])
a=rd('tx201-x4.png'); m=mt('tx201-m.png'); L=a.mean(2); hard=nd.binary_fill_holes(m>.5); al=np.where(nd.binary_erosion(hard,iterations=9),1,np.clip((232-L)/70,0,1)*np.clip((m-.15)/.3,0,1)); yel=(a[...,0]-a[...,2]>60)&(m>.3); al=np.maximum(al,yel); save('tx201',a,nd.gaussian_filter(big(al),.9),6)
