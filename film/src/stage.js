// The shape of the film: 1920x1080 unless the address says otherwise, such as ?w=1080&h=1920
const q=new URLSearchParams(location.search);export const W=+(q.get('w')||1920),H=+(q.get('h')||1080),V=H>W,TALL=H>1600;
/** one value for each shape: wide, 9:16, 4:5 */
export const pick=(wide,tall,feed)=>!V?wide:TALL?tall:feed;
export const CX=W/2,CY=H/2;
