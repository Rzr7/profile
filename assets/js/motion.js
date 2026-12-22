import * as T from '../vendor/three/three.module.min.js';

// Same XYZ Euler order as Object3D. A single immutable record per object
// drives both the position and the inverse-transpose normal transform.
const transforms=`
  attribute vec4 seed;
  uniform float motionTime,phase;
  mat4 pose(vec3 p,vec3 angles,vec3 scale){
    vec3 c=cos(angles),s=sin(angles);
    vec3 x=vec3(c.y*c.z,c.x*s.z+s.x*s.y*c.z,s.x*s.z-c.x*s.y*c.z);
    vec3 y=vec3(-c.y*s.z,c.x*c.z-s.x*s.y*s.z,s.x*c.z+c.x*s.y*s.z);
    vec3 z=vec3(s.y,-s.x*c.y,c.x*c.y);
    return mat4(vec4(x*scale.x,0.),vec4(y*scale.y,0.),vec4(z*scale.z,0.),vec4(p,1.));
  }
`;

export function animated(group,geometry,material,seeds,motion){
  const count=seeds.length/4;
  geometry.setAttribute('seed',new T.InstancedBufferAttribute(seeds,4));
  const mesh=new T.InstancedMesh(geometry,material,count);
  mesh.frustumCulled=false;
  group.add(mesh);
  const motionTime={value:0},phase={value:0};
  const prepare=material.onBeforeCompile;
  material.customProgramCacheKey=()=>motion;
  material.onBeforeCompile=shader=>{
    prepare.call(material,shader);
    Object.assign(shader.uniforms,{motionTime,phase});
    shader.vertexShader=transforms+shader.vertexShader.replace(/void main\s*\(\s*\)\s*\{/, `
      mat4 flightPose(){
        float i=float(gl_InstanceID);
        ${motion}
      }
      void main(){
        mat4 animatedPose=flightPose();
        #define instanceMatrix animatedPose
    `);
  };
  return (time,t=0,visible=true)=>{
    mesh.visible=visible;
    motionTime.value=time;
    phase.value=t;
  };
}
