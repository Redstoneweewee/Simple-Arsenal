//|---------------------------------------|
//|---------------------------------------|
//| includes                              |
//|---------------------------------------|
//|---------------------------------------|

#include <iostream>
#include <sstream>
#include <fstream>
#include <vector>
#include <variant>
#include <unordered_set>
#include <queue>
#include "gun_stats.h"
using namespace std;


// Function to get string representation
inline std::string toString(attributeType attribute) {
    
    if(std::holds_alternative<int>(attribute)) {
        int num = std::get<int>(attribute);
        return to_string(num);
    }
    else if(std::holds_alternative<double>(attribute)) {
        double num = std::get<double>(attribute);
        return to_string(num);
    }
    else if (std::holds_alternative<FiringModes>(attribute)) {
        FiringModes mode = std::get<FiringModes>(attribute);
        return string(magic_enum::enum_name(mode));
    }
    else if (std::holds_alternative<firingRates>(attribute)) {
        firingRates mode = std::get<firingRates>(attribute);
        return string(magic_enum::enum_name(mode));
    }
    else if (std::holds_alternative<Spread>(attribute)) {
        Spread mode = std::get<Spread>(attribute);
        return string(magic_enum::enum_name(mode));
    }
    else if (std::holds_alternative<Magazines>(attribute)) {
        Magazines mode = std::get<Magazines>(attribute);
        return string(magic_enum::enum_name(mode));
    }
    else if (std::holds_alternative<ReloadTime>(attribute)) {
        ReloadTime mode = std::get<ReloadTime>(attribute);
        return string(magic_enum::enum_name(mode));
    }
    throw std::runtime_error("undefined attribute");
}




class FirearmAttribute {
    private:
    attribute mAttribute;
    double mWeight;

    public:
    friend ostream& operator<<(ostream& os, const FirearmAttribute& obj) {
        os << "[attribute: " << toString(obj.mAttribute) << ", weight: " << obj.mWeight << "]";
        return os;
    }
    
    // Assignment Operator for Different Types
    FirearmAttribute& operator=(int v) { mAttribute = v; return *this; }
    FirearmAttribute& operator=(double v) { mAttribute = v; return *this; }
    FirearmAttribute& operator=(FiringModes v) { mAttribute = v; return *this; }
    FirearmAttribute& operator=(firingRates v) { mAttribute = v; return *this; }
    FirearmAttribute& operator=(Spread v) { mAttribute = v; return *this; }
    FirearmAttribute& operator=(Magazines v) { mAttribute = v; return *this; }
    FirearmAttribute& operator=(ReloadTime v) { mAttribute = v; return *this; }

    template <typename T>
    T get() const {
        if (std::holds_alternative<T>(mAttribute)) {
            return std::get<T>(mAttribute);
        } else {
            throw std::bad_variant_access();  // or handle error in another way
        }
    }

    FirearmAttribute(attribute attribute, double weight) {
        mAttribute = attribute;
        mWeight = weight;
    }
    double weight() const {
        return mWeight;
    }
};




//|-------------------------------------------|
//|-------------------------------------------|
//| available attributes for each weapon type |
//|-------------------------------------------|
//|-------------------------------------------|


vector<vector<FirearmAttribute>> firearmAttributesMatrix = {
    { FirearmAttribute(FiringModes::Burst, 0), //0 Firing Modes
      FirearmAttribute(FiringModes::Auto, 0), 
      FirearmAttribute(FiringModes::SemiAndBurst, 3), 
      FirearmAttribute(FiringModes::SemiAndAuto, 5), 
      FirearmAttribute(FiringModes::BurstAndAuto, 8), 
      FirearmAttribute(FiringModes::All, 15) },

    { FirearmAttribute(firingRates::Slow, 0), //1 Fire Rate
      FirearmAttribute(firingRates::Normal, 10), 
      FirearmAttribute(firingRates::Fast, 20) },
    
    { FirearmAttribute(Spread::VeryHigh, 0), //2 Spread
      FirearmAttribute(Spread::High, 2), 
      FirearmAttribute(Spread::Medium, 4), 
      FirearmAttribute(Spread::Low, 10), 
      FirearmAttribute(Spread::VeryLow, 18)  },
    
    { FirearmAttribute(Magazines::Normal, 0), //3 Magazines
      FirearmAttribute(Magazines::HollowPoint, 2), 
      FirearmAttribute(Magazines::ArmorPiercing, 10), 
      FirearmAttribute(Magazines::AntiMaterial, 8), 
      FirearmAttribute(Magazines::Exploding, 8), 
      FirearmAttribute(Magazines::Incendiary, 5)  },
    
    { FirearmAttribute(ReloadTime::VerySlow, 0), //4 Reload Time
      FirearmAttribute(ReloadTime::Slow, 2), 
      FirearmAttribute(ReloadTime::Normal, 4), 
      FirearmAttribute(ReloadTime::Fast, 8), 
      FirearmAttribute(ReloadTime::VeryFast, 16) },

    { //5 Bullet Damage, Added during runtime
    },
      
    { FirearmAttribute(1.2, 0), //6 Headshot multipliers
      FirearmAttribute(1.3, 7.5),
      FirearmAttribute(1.4, 12),
      FirearmAttribute(1.5, 16.5),
      FirearmAttribute(1.6, 21),
      FirearmAttribute(1.7, 25.5),
      FirearmAttribute(1.8, 30) },
      
    { FirearmAttribute(1, 0), //7 Pierce
      FirearmAttribute(2, 6),
      FirearmAttribute(3, 12),
      FirearmAttribute(4, 18) },
      
    { //8 Magazine sizes, Added during runtime
    }
};





//|-------------------------------------------|
//|-------------------------------------------|
//| firearm Obj                               | 
//|-------------------------------------------|
//|-------------------------------------------|

class Firearm {
    public:
    FiringModes firingMode;
    firingRates firingRate;
    Spread spread;
    vector<Magazines> magazines;
    ReloadTime reloadTime;
    int bulletDamage;
    double headshotMultiplier;
    int pierce;
    int magazineSize;
    double totalWeight = 0;

    // Overload < operator
    bool operator<(const Firearm& other) const {
        return totalWeight < other.totalWeight;
    }

    // Overload > operator
    bool operator>(const Firearm& other) const {
        return totalWeight > other.totalWeight;
    }
    Firearm(vector<vector<FirearmAttribute>> firearmAttributes) {
        firingMode = firearmAttributes[0][0].get<FiringModes>();
        firingRate   = firearmAttributes[1][0].get<firingRates>();
        spread     = firearmAttributes[2][0].get<Spread>();
        for(int i=0; i<firearmAttributes[3].size(); i++) {
            magazines.push_back(firearmAttributes[3][i].get<Magazines>());
        }
        reloadTime         = firearmAttributes[4][0].get<ReloadTime>();
        bulletDamage       = firearmAttributes[5][0].get<int>();
        headshotMultiplier = firearmAttributes[6][0].get<double>();
        pierce             = firearmAttributes[7][0].get<int>();
        magazineSize       = firearmAttributes[8][0].get<int>();

        for(int i=0; i<firearmAttributes.size(); i++) {
            for(int j=0; j<firearmAttributes[i].size(); j++) {
                totalWeight += firearmAttributes[i][j].weight();
            }
        }
    }
    string attributesToString(bool pretty) const {
        string output = "";
        if(pretty) {
            output += "totalWeight: " + toString(totalWeight) + "\n";
            output += "firingMode: " + toString(firingMode) + "\n";
            output += "firingRate: " + toString(firingRate) + "\n";
            output += "spread: " + toString(spread) + "\n";
    
            output += "Magazines: [";
            for(int i=0; i<magazines.size(); i++) {
                output += toString(magazines[i]) + ", ";
            }
            output = output.substr(0,output.length()-2) + "]\n";
    
            output += "reloadTime: " + toString(reloadTime) + "\n";
    
            output += "bulletDamage: " + toString(bulletDamage) + "\n";
            output += "headshotMultiplier: " + toString(headshotMultiplier) + "\n";
            output += "pierce: " + toString(pierce) + "\n";
            output += "magazineSize: " + toString(magazineSize) + "\n";
        }
        else {
            output += "[" + toString(totalWeight) + "],\t";
            output += "[" + toString(firingMode) + "],\t";
            output += "[" + toString(firingRate) + "],\t";
            output += "[" + toString(spread) + "],\t";
            output += "[" + toString(reloadTime) + "],\t";
            output += "[" + toString(bulletDamage) + "],\t";
            output += "[" + toString(headshotMultiplier) + "],\t";
            output += "[" + toString(pierce) + "],\t";
            output += "[" + toString(magazineSize) + "]\t";
            output += "[";
            for(int i=0; i<magazines.size(); i++) {
                output += toString(magazines[i]) + ", ";
            }
            output = output.substr(0,output.length()-2) + "]";
            output += "\n";
        }
        return output;
    }
};

std::string cleanString(const std::string& str);
std::vector<std::string> splitString(const std::string& str, const std::string& delimiter);
vector<int> generateCombinations(vector<FirearmAttribute> at);


FiringModes toFiringMode(const std::string& str) {
    auto mode = magic_enum::enum_cast<FiringModes>(str);
    if (mode) {
        return *mode;
    }
    throw runtime_error("could not convert enum to FiringModes");
}
firingRates tofiringRate(const std::string& str) {
    auto mode = magic_enum::enum_cast<firingRates>(str);
    if (mode) {
        return *mode;
    }
    throw runtime_error("could not convert enum to firingRates");
}
Spread toSpread(const std::string& str) {
    auto mode = magic_enum::enum_cast<Spread>(str);
    if (mode) {
        return *mode;
    }
    throw runtime_error("could not convert enum to Spread");
}
Magazines toMagazine(const std::string& str) {
    auto mode = magic_enum::enum_cast<Magazines>(str);
    if (mode) {
        return *mode;
    }
    throw runtime_error("could not convert enum to Magazines");
}
ReloadTime toReloadTime(const std::string& str) {
    auto mode = magic_enum::enum_cast<ReloadTime>(str);
    if (mode) {
        return *mode;
    }
    throw runtime_error("could not convert enum to ReloadTime");
}


//|-------------------------------------------|
//|-------------------------------------------|
//| main                                      |
//|-------------------------------------------|
//|-------------------------------------------|

int main() {

    for(int i=1; i<=120; i++) { //For Bullet Damages 1 --> 120
        firearmAttributesMatrix[5].push_back(FirearmAttribute(i, i));
    }
    for(int i=1; i<=100; i++) { //For Magazine Sizes 1 --> 100
        firearmAttributesMatrix[8].push_back(FirearmAttribute(i, ((double)i)/2));
    }

    const vector<vector<FirearmAttribute>> usingMatrix = firearmAttributesMatrix;
    
    vector<vector<FirearmAttribute>> actualMatrix = {vector<FirearmAttribute>{}, vector<FirearmAttribute>{}, vector<FirearmAttribute>{}, vector<FirearmAttribute>{}, vector<FirearmAttribute>{}, vector<FirearmAttribute>{}, vector<FirearmAttribute>{}, vector<FirearmAttribute>{}, vector<FirearmAttribute>{}};
    
    ifstream inFile("restrictions.txt");
    ofstream outFile("allGuns.txt");
    if(!outFile.is_open() || !inFile.is_open()) {
        exit(1);
    }

    outFile << "-------------------------------------------------------------------------------------------------\n";
    outFile << "TotalWeight     FirMode FirRate Spread      RelTime DMG     HS Mult     Pierce  MagSize Magazines\n\n";
             // [57.500000],	[Auto],	[Slow],	[Medium],	[Fast],	[25],	[1.200000],	[2],	[25]	[Normal, HollowPoint]
    string line;

    //restrictions
    size_t index = 0;
    
    unordered_set<FiringModes> set0;
    unordered_set<firingRates> set1;
    unordered_set<Spread> set2;
    unordered_set<Magazines> set3;
    unordered_set<ReloadTime> set4;
    unordered_set<int> set5;
    unordered_set<double> set6;
    unordered_set<int> set7;
    unordered_set<int> set8;
    double weightRestriction[2] = {0, 999};

    while(!inFile.eof() && index <= 9) {
        getline(inFile, line);
        if(line[0] == '#' || line == "") { continue; }
        else if(line[0] == '-') {
            for(FirearmAttribute at : usingMatrix[index]) {
                actualMatrix[index].push_back(at);
            }
            index++;
            continue;
        }
        vector<string> lineRestrictions;
        switch(index) {
            case 0: //Firing Mode
            lineRestrictions = splitString(line, ",");
            for(string rest : lineRestrictions) { set0.insert(toFiringMode(rest)); }
            for(FirearmAttribute at : usingMatrix[0]) {
                if(set0.find(at.get<FiringModes>()) != set0.end()) {
                    actualMatrix[0].push_back(at);
                }
            }
            break;
            
            case 1: //Fire Rate
            lineRestrictions = splitString(line, ",");
            for(string rest : lineRestrictions) { set1.insert(tofiringRate(rest)); }
            for(FirearmAttribute at : usingMatrix[1]) {
                if(set1.find(at.get<firingRates>()) != set1.end()) {
                    actualMatrix[1].push_back(at);
                }
            }
            break;
            
            case 2: //Spread
            lineRestrictions = splitString(line, ",");
            for(string rest : lineRestrictions) { set2.insert(toSpread(rest)); }
            for(FirearmAttribute at : usingMatrix[2]) {
                if(set2.find(at.get<Spread>()) != set2.end()) {
                    actualMatrix[2].push_back(at);
                }
            }
            break;

            case 3: //Magazines
            lineRestrictions = splitString(line, ",");
            for(string rest : lineRestrictions) { set3.insert(toMagazine(rest)); }
            for(FirearmAttribute at : usingMatrix[3]) {
                if(set3.find(at.get<Magazines>()) != set3.end()) {
                    actualMatrix[3].push_back(at);
                }
            }
            break;

            case 4: //Reload Time
            lineRestrictions = splitString(line, ",");
            for(string rest : lineRestrictions) { set4.insert(toReloadTime(rest)); }
            for(FirearmAttribute at : usingMatrix[4]) {
                if(set4.find(at.get<ReloadTime>()) != set4.end()) {
                    actualMatrix[4].push_back(at);
                }
            }
            break;
            
            case 5: //Damage
            if(line[0] == '{') {
                lineRestrictions = splitString(line, ",");
                const int min = stoi(lineRestrictions[0]);
                const int max = stoi(lineRestrictions[1]);
                for(int i=min; i<=max; i++) {
                    set5.insert(i);
                }
            }
            else { lineRestrictions = splitString(line, ","); }
            
            for(string rest : lineRestrictions) { set5.insert(stoi(rest)); }
            for(FirearmAttribute at : usingMatrix[5]) {
                if(set5.find(at.get<int>()) != set5.end()) {
                    actualMatrix[5].push_back(at);
                }
            }
            break;

            case 6: //Headdshot Multiplier
            lineRestrictions = splitString(line, ",");
            for(string rest : lineRestrictions) { set6.insert(stod(rest)); }
            for(FirearmAttribute at : usingMatrix[6]) {
                if(set6.find(at.get<double>()) != set6.end()) {
                    actualMatrix[6].push_back(at);
                }
            }
            break;
            
            case 7: //Pierce
            lineRestrictions = splitString(line, ",");
            for(string rest : lineRestrictions) { set7.insert(stoi(rest)); }
            for(FirearmAttribute at : usingMatrix[7]) {
                if(set7.find(at.get<int>()) != set7.end()) {
                    actualMatrix[7].push_back(at);
                }
            }
            break;
            
            case 8: //Magazine Size
            lineRestrictions = splitString(line, ",");
            for(string rest : lineRestrictions) { set8.insert(stoi(rest)); }
            for(FirearmAttribute at : usingMatrix[8]) {
                if(set8.find(at.get<int>()) != set8.end()) {
                    actualMatrix[8].push_back(at);
                }
            }
            break;
            
            case 9: //Total Weight Restriction
            lineRestrictions = splitString(line, ",");
            if(lineRestrictions.size() >= 1) { weightRestriction[0] = stod(lineRestrictions[0]); }
            if(lineRestrictions.size() >= 2) {weightRestriction[1] = stod(lineRestrictions[1]); }
            break;
        }
        index++;
    }

    vector<FirearmAttribute> magazines = actualMatrix[3];
    vector<int> combinations = generateCombinations(magazines);
    priority_queue<Firearm> firearmQueue;

    for(auto a0 : actualMatrix[0]) {
    for(auto b1 : actualMatrix[1]) {
    for(auto c2 : actualMatrix[2]) {
    for(auto e4 : actualMatrix[4]) {
    for(auto f5 : actualMatrix[5]) {
    for(auto g6 : actualMatrix[6]) {
    for(auto h7 : actualMatrix[7]) {
    for(auto i8 : actualMatrix[8]) {
        for(int magNum : combinations) {
            vector<FirearmAttribute> magAttributes = {usingMatrix[3][0]};
            if(magNum & (1 << 0)) { magAttributes.push_back(usingMatrix[3][1]); }
            if(magNum & (1 << 1)) { magAttributes.push_back(usingMatrix[3][2]); }
            if(magNum & (1 << 2)) { magAttributes.push_back(usingMatrix[3][3]); }
            if(magNum & (1 << 3)) { magAttributes.push_back(usingMatrix[3][4]); }
            if(magNum & (1 << 4)) { magAttributes.push_back(usingMatrix[3][5]); }

            const vector<vector<FirearmAttribute>> attributes = {
                { a0 },
                { b1 },
                { c2 },
                { magAttributes },
                { e4 },
                { f5 },
                { g6 },
                { h7 },
                { i8 },
            };
            const Firearm testFirearm(attributes);
            if(weightRestriction[0] <= testFirearm.totalWeight && testFirearm.totalWeight <= weightRestriction[1]) {
                firearmQueue.push(testFirearm);
            }
        }
    }}}}}}}}
    while(!firearmQueue.empty()) {
        Firearm firearm = firearmQueue.top();
        outFile << firearm.attributesToString(false);
        firearmQueue.pop();
    }
    outFile.close();
    return 0;
}





// Function to clean a string by removing non-alphanumeric characters
std::string cleanString(const std::string& str) {
    std::string cleaned;
    for (char c : str) {
        if (std::isalnum(c) || c == '.') {
            cleaned += c;  // Keep alphanumeric characters only
        }
    }
    return cleaned;
}

// Function to split the string by the delimiter
std::vector<std::string> splitString(const std::string& str, const std::string& delimiter) {
    std::vector<std::string> tokens;
    size_t start = 0;
    size_t end = str.find(delimiter);

    // Split the string using the string delimiter
    while (end != std::string::npos) {
        std::string token = str.substr(start, end - start);
        tokens.push_back(cleanString(token));  // Clean the token before adding
        start = end + delimiter.length();
        end = str.find(delimiter, start);
    }
    
    // Add the last token after the final delimiter
    std::string lastToken = str.substr(start);
    tokens.push_back(cleanString(lastToken));

    return tokens;
}


vector<int> generateCombinations(vector<FirearmAttribute> at) {
    vector<int> output = {0}; //0 represents just Normal
    //Normal is always usable & is the first element so skip it
    int total = (1 << 5);
    
    for(int i=1; i<total; i++) {
        output.push_back(i);
    }
    //0 = HollowPoint, 1 = ArmorPiercing, 2 = AntiMaterial, 3 = Exploding, 4 = Incendiary
    /**
     * xxxx1 = HollowPoint
     * xxx1x = ArmorPiercing
     * xx1xx = AntiMaterial
     * x1xxx = Exploding
     * 1xxxx = Incendiary
     */
    vector<bool> containsEach = {false, false, false, false, false}; 
    for(int i=0; i<at.size(); i++) {
        if(at[i].get<Magazines>() == Magazines::HollowPoint) {
            containsEach[0] = true;
            break;
        }
    }
    for(int i=0; i<at.size(); i++) {
        if(at[i].get<Magazines>() == Magazines::ArmorPiercing) {
            containsEach[1] = true;
            break;
        }
    }
    for(int i=0; i<at.size(); i++) {
        if(at[i].get<Magazines>() == Magazines::AntiMaterial) {
            containsEach[2] = true;
            break;
        }
    }
    for(int i=0; i<at.size(); i++) {
        if(at[i].get<Magazines>() == Magazines::Exploding) {
            containsEach[3] = true;
            break;
        }
    }
    for(int i=0; i<at.size(); i++) {
        if(at[i].get<Magazines>() == Magazines::Incendiary) {
            containsEach[4] = true;
            break;
        }
    }
    int removeMask = 1;
    for(bool contains : containsEach) {
        if(contains) {
            removeMask = (removeMask << 1);
            continue;
        }
        vector<int> filtered;
        for(int num : output) {
            if(!(num & removeMask) || num == 0) {
                filtered.push_back(num);
            }
        }
        output = filtered;
        removeMask = (removeMask << 1);
    }
    return output;
}